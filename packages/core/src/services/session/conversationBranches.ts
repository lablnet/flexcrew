import { randomUUID } from 'node:crypto';
import type { BaseMessage } from '@langchain/core/messages';
import type { SerializedMessage } from '../../types/session.js';
import { extractTextContent } from '../../utils/messageContent.js';
import { deserializeMessages, serializedMessageId, serializeMessages } from './messageSerializer.js';

/**
 * Conversation branching ("edit a message and keep both versions", like ChatGPT).
 *
 * The agent only ever sees one linear transcript. Alternatives live beside it as *forks*:
 * a fork sits right after a parent message (or at the very start) and lists the versions of the
 * user message that follows it. Exactly one version is active; its messages are the live
 * transcript. Every other version stores its own tail (that user message and everything after it).
 * Switching swaps tails, so each version keeps its own history, including forks nested inside it.
 *
 * Forks are keyed by message ids, not positions, so they survive compaction or rewinds that
 * shift positions: a fork whose parent is gone is simply not shown.
 *
 * Everything here is pure: inputs are never mutated and every operation returns new values.
 */

export const BRANCH_STORE_VERSION = 1;
/** Most versions one user message may have. */
export const MAX_VERSIONS_PER_MESSAGE = 50;
/** Most forks one conversation may hold. */
export const MAX_FORKS = 500;

export interface BranchVersion {
  userMessageId: string;
  /** This version's messages from its user message onward; null for the active version (it is the live transcript). */
  tail: SerializedMessage[] | null;
}

export interface BranchFork {
  id: string;
  /** Id of the message just before the versioned user message; null when it is the first message. */
  parentId: string | null;
  versions: BranchVersion[];
  /** Index into `versions` of the version shown in the live transcript. */
  active: number;
}

export interface BranchStore {
  version: typeof BRANCH_STORE_VERSION;
  forks: BranchFork[];
}

/** What the UI needs to draw "‹ 2 / 3 ›" under a user message. */
export interface BranchInfo {
  forkId: string;
  /** 1-based position of this message's version. */
  position: number;
  count: number;
}

export type BranchErrorCode =
  | 'message-not-found'
  | 'not-a-user-message'
  | 'command-message'
  | 'missing-message-id'
  | 'duplicate-version-id'
  | 'fork-not-found'
  | 'version-not-found'
  | 'fork-not-in-conversation'
  | 'inconsistent-fork'
  | 'too-many-versions'
  | 'history-disabled';

/** A branching request that cannot be honoured; `code` is stable for callers and tests. */
export class BranchError extends Error {
  constructor(readonly code: BranchErrorCode, message: string) {
    super(message);
    this.name = 'BranchError';
  }
}

export function emptyBranchStore(): BranchStore {
  return { version: BRANCH_STORE_VERSION, forks: [] };
}

/** Gives every message without an id a fresh one (in place). Returns whether anything changed. */
export function ensureMessageIds(messages: BaseMessage[]): boolean {
  let changed = false;
  for (const message of messages) {
    if (!message.id) { message.id = randomUUID(); changed = true; }
  }
  return changed;
}

/** Id of the message before `index`, `null` at the start, or `undefined` when that message has no id. */
function parentIdAt(messages: BaseMessage[], index: number): string | null | undefined {
  return index === 0 ? null : messages[index - 1]?.id;
}

function forkContaining(store: BranchStore, parentId: string | null, messageId: string): BranchFork | undefined {
  return store.forks.find(fork => fork.parentId === parentId && fork.versions.some(version => version.userMessageId === messageId));
}

function replaceFork(store: BranchStore, updated: BranchFork): BranchStore {
  return { ...store, forks: store.forks.map(fork => (fork.id === updated.id ? updated : fork)) };
}

/**
 * Version info for each user message in `messages` that has alternatives, keyed by message id.
 * Messages without alternatives, or whose fork is not part of this transcript, are omitted.
 */
export function branchInfo(messages: BaseMessage[], store: BranchStore): Map<string, BranchInfo> {
  const info = new Map<string, BranchInfo>();
  if (store.forks.length === 0) return info;
  messages.forEach((message, index) => {
    if (message.getType() !== 'human' || !message.id) return;
    const parentId = parentIdAt(messages, index);
    if (parentId === undefined) return;
    const fork = forkContaining(store, parentId, message.id);
    if (!fork || fork.versions.length < 2) return;
    info.set(message.id, { forkId: fork.id, position: fork.versions.findIndex(v => v.userMessageId === message.id) + 1, count: fork.versions.length });
  });
  return info;
}

export interface EditResult {
  /** The transcript up to (not including) the edited message. The edited message is appended by the caller. */
  messages: BaseMessage[];
  store: BranchStore;
  forkId: string;
  /** Position of the edited message in the original transcript. */
  index: number;
}

/**
 * Starts a new version of the user message `messageId`. The current version (that message and
 * everything after it) is stored on the fork, and the live transcript is cut back to what came
 * before. `newMessageId` is the id the caller will give the replacement user message.
 * Callers must give every message an id first ({@link ensureMessageIds}).
 */
export function startEdit(messages: BaseMessage[], store: BranchStore, messageId: string, newMessageId: string): EditResult {
  const index = messages.findIndex(message => message.id === messageId);
  if (index < 0) throw new BranchError('message-not-found', 'That message is no longer part of the conversation.');
  if (messages[index]!.getType() !== 'human') throw new BranchError('not-a-user-message', 'Only your own messages can be edited.');
  // Slash commands run actions; replaying one with different text would not be an edit of a message.
  if (extractTextContent(messages[index]!.content).trim().startsWith('/')) throw new BranchError('command-message', 'Commands can’t be edited. Send a new command instead.');
  const parentId = parentIdAt(messages, index);
  if (parentId === undefined) throw new BranchError('missing-message-id', 'The message before this one has no id, so it cannot be branched.');
  if (!newMessageId) throw new BranchError('missing-message-id', 'The new message needs an id.');

  const existing = forkContaining(store, parentId, messageId);
  const tail = serializeMessages(messages.slice(index));

  let fork: BranchFork;
  if (existing) {
    const current = existing.versions[existing.active];
    if (!current || current.userMessageId !== messageId) {
      throw new BranchError('inconsistent-fork', 'This message is not the active version, so it cannot be edited.');
    }
    if (existing.versions.length >= MAX_VERSIONS_PER_MESSAGE) throw new BranchError('too-many-versions', `A message can have at most ${MAX_VERSIONS_PER_MESSAGE} versions.`);
    if (existing.versions.some(version => version.userMessageId === newMessageId)) throw new BranchError('duplicate-version-id', 'That message id is already used by another version.');
    fork = {
      ...existing,
      versions: [...existing.versions.map((version, i) => (i === existing.active ? { ...version, tail } : version)), { userMessageId: newMessageId, tail: null }],
      active: existing.versions.length,
    };
  } else {
    if (store.forks.length >= MAX_FORKS) throw new BranchError('too-many-versions', 'This conversation has too many edited messages.');
    fork = {
      id: randomUUID(),
      parentId,
      versions: [{ userMessageId: messageId, tail }, { userMessageId: newMessageId, tail: null }],
      active: 1,
    };
  }

  const prefix = messages.slice(0, index);
  const next: BranchStore = existing ? replaceFork(store, fork) : { ...store, forks: [...store.forks, fork] };
  return { messages: prefix, store: pruneBranchStore(prefix, next), forkId: fork.id, index };
}

export interface SwitchResult {
  messages: BaseMessage[];
  store: BranchStore;
}

/**
 * Makes `target` (an index into the fork's versions) the live version: the current version's
 * messages are stored on the fork and the target's are restored into the transcript.
 */
export function switchVersion(messages: BaseMessage[], store: BranchStore, forkId: string, target: number): SwitchResult {
  const fork = store.forks.find(candidate => candidate.id === forkId);
  if (!fork) throw new BranchError('fork-not-found', 'That edited message no longer has versions.');
  if (!Number.isInteger(target) || target < 0 || target >= fork.versions.length) throw new BranchError('version-not-found', 'That version does not exist.');
  if (target === fork.active) return { messages, store };

  const parentIndex = fork.parentId === null ? -1 : messages.findIndex(message => message.id === fork.parentId);
  if (fork.parentId !== null && parentIndex < 0) throw new BranchError('fork-not-in-conversation', 'That edited message is not in the visible conversation.');
  const index = parentIndex + 1;

  const current = fork.versions[fork.active]!;
  // The live tail is either the active version's user message onward, or empty (an edit that has not been sent yet).
  if (messages[index] !== undefined && messages[index]!.id !== current.userMessageId) {
    throw new BranchError('inconsistent-fork', 'The conversation does not match this edited message.');
  }
  const targetTail = fork.versions[target]!.tail;
  if (!targetTail) throw new BranchError('inconsistent-fork', 'That version has no saved messages.');

  const updated: BranchFork = {
    ...fork,
    versions: fork.versions.map((version, i) => (i === fork.active ? { ...version, tail: serializeMessages(messages.slice(index)) } : i === target ? { ...version, tail: null } : version)),
    active: target,
  };
  const nextMessages = [...messages.slice(0, index), ...deserializeMessages(targetTail)];
  return { messages: nextMessages, store: pruneBranchStore(nextMessages, replaceFork(store, updated)) };
}

/**
 * Drops forks that can no longer appear: those whose parent message is neither in the live
 * transcript nor inside any stored tail reachable from it (for example after compaction removed it).
 * Forks nested inside stored tails are kept, because switching can bring them back.
 */
export function pruneBranchStore(messages: BaseMessage[], store: BranchStore): BranchStore {
  const known = new Set(messages.map(message => message.id).filter((id): id is string => !!id));
  const reachable = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const fork of store.forks) {
      if (reachable.has(fork.id)) continue;
      if (fork.parentId !== null && !known.has(fork.parentId)) continue;
      reachable.add(fork.id);
      grew = true;
      for (const version of fork.versions) {
        for (const item of version.tail ?? []) {
          const id = serializedMessageId(item);
          if (id) known.add(id);
        }
      }
    }
  }
  return reachable.size === store.forks.length ? store : { ...store, forks: store.forks.filter(fork => reachable.has(fork.id)) };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isSerialized = (value: unknown): value is SerializedMessage => isRecord(value) && typeof value.type === 'string';

/**
 * Validates a store read from disk or a database. Anything malformed is dropped rather than trusted,
 * and the one-active-version invariant is repaired, so corrupt data can never break the conversation.
 */
export function sanitizeBranchStore(raw: unknown): BranchStore {
  if (!isRecord(raw) || raw.version !== BRANCH_STORE_VERSION || !Array.isArray(raw.forks)) return emptyBranchStore();
  const seen = new Set<string>();
  const forks: BranchFork[] = [];
  for (const candidate of raw.forks) {
    if (forks.length >= MAX_FORKS) break;
    if (!isRecord(candidate) || typeof candidate.id !== 'string' || !candidate.id || seen.has(candidate.id)) continue;
    if (candidate.parentId !== null && typeof candidate.parentId !== 'string') continue;
    if (!Array.isArray(candidate.versions) || candidate.versions.length === 0 || candidate.versions.length > MAX_VERSIONS_PER_MESSAGE) continue;
    if (!Number.isInteger(candidate.active) || (candidate.active as number) < 0 || (candidate.active as number) >= candidate.versions.length) continue;
    const versions: BranchVersion[] = [];
    const messageIds = new Set<string>();
    let valid = true;
    candidate.versions.forEach((entry: unknown, i: number) => {
      if (!isRecord(entry) || typeof entry.userMessageId !== 'string' || !entry.userMessageId || messageIds.has(entry.userMessageId)) { valid = false; return; }
      messageIds.add(entry.userMessageId);
      const tail = Array.isArray(entry.tail) && entry.tail.every(isSerialized) ? (entry.tail as SerializedMessage[]) : null;
      // Active version has no stored tail; every other version must have one (possibly empty).
      versions.push({ userMessageId: entry.userMessageId, tail: i === candidate.active ? null : tail ?? [] });
    });
    if (!valid) continue;
    seen.add(candidate.id);
    forks.push({ id: candidate.id, parentId: candidate.parentId as string | null, versions, active: candidate.active as number });
  }
  return { version: BRANCH_STORE_VERSION, forks };
}
