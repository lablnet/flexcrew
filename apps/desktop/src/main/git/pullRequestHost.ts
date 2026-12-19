/**
 * Desktop side of pull requests for the open Code chat. The workflow and every rule live in core
 * (`services/git/`); this decides which folder is meant, keeps the per-chat auto-fix switch and
 * polls for failures. Dependencies are injected so it is tested without Electron.
 */
import { decideAutoFix, emptyAutoFixState, type AutoFixState } from '@flexcrew/core/services/git/autoFix.js';
import {
  createPullRequest, enableMergeWhenReady, pullRequestDraftInput, pullRequestEvidence, pullRequestStatus, suggestPullRequestText,
  type PullRequestDeps,
} from '@flexcrew/core/services/git/pullRequestService.js';
import { parseHostKindAnswer, type GitHostKind } from '@flexcrew/core/services/git/gitHost.js';
import { parsePrDraft, prDraftPrompt } from '@flexcrew/core/services/git/prDraft.js';
import type { PullRequestStatus } from '@flexcrew/core/services/git/pullRequestService.js';
import type { PullRequest } from '@flexcrew/core/services/git/pullRequests.js';
import type { CreatePullRequestOutcome, PullRequestView } from '../../shared/types/pullRequest.js';

export interface OpenCodeChat {
  sessionName: string;
  /** The chat's folder (its worktree when it has one). */
  folder: string;
  processing: boolean;
  /** How to reach Git and the host's CLI for this chat; set for a chat on another machine, where they run there. */
  git?: PullRequestDeps;
}

export interface PullRequestHostDeps {
  git: PullRequestDeps;
  /** The open chat when it is a Code chat with a folder; null otherwise. */
  current(): OpenCodeChat | null;
  openExternal(url: string): void;
  /** Save the user's answer to "what kind of server is this?" for a self-hosted host name. */
  rememberHostKind(host: string, kind: Exclude<GitHostKind, 'unknown'>): void;
  /** Hand a message to the open chat's queue (the renderer sends it like a typed message). */
  sendToChat(sessionName: string, text: string): void;
  notify(sessionName: string, text: string): void;
  /** The "archive a chat when its pull request is merged" setting. */
  archiveOnMerge?(): boolean;
  /** Archive a chat (hide it from the list; nothing is deleted). */
  archive?(sessionName: string): Promise<void>;
  /** Ask the open chat's model one question without tools (used to draft the text). */
  ask?(prompt: string): Promise<string>;
  /** The status of a chat's branch was read (its pull request belongs to the chat: `chatPullRequestsHost`). */
  onStatus?(sessionName: string, status: PullRequestStatus): void;
  /** The user created a pull request with the bar. */
  onCreated?(sessionName: string, pullRequest: PullRequest): void;
}

interface AutoFixEntry { on: boolean; state: AutoFixState; note?: string }

/**
 * Auto-fix belongs to one pull request of one chat: a chat can have several (one per branch), and
 * switching the branch must not carry the switch over to another pull request.
 */
const autoFixKey = (sessionName: string, url: string | undefined) => `${sessionName}\n${url ?? ''}`;

export function createPullRequestHost(deps: PullRequestHostDeps) {
  const autoFix = new Map<string, AutoFixEntry>();
  /** The pull request each chat's branch had when it was last read (the one the bar shows). */
  const shown = new Map<string, string | undefined>();
  let polling = false;

  const entryOf = (sessionName: string) => autoFix.get(autoFixKey(sessionName, shown.get(sessionName)));

  /** Git and the host CLI for this chat: this computer's, or its machine's. */
  function gitOf(open: OpenCodeChat): PullRequestDeps {
    return open.git ?? deps.git;
  }

  function chat(): OpenCodeChat {
    const open = deps.current();
    if (!open) throw new Error('Pull requests are available in Code chats that have a project folder.');
    return open;
  }

  /** Read the branch's status: remembers which pull request the chat's bar shows and tells the chat's pull request list. */
  async function statusOf(open: OpenCodeChat): Promise<PullRequestStatus> {
    const status = await pullRequestStatus(open.folder, gitOf(open));
    shown.set(open.sessionName, status.pullRequest?.url);
    try { deps.onStatus?.(open.sessionName, status); } catch { /* the list is a side record; the bar must still show */ }
    return status;
  }

  async function view(open: OpenCodeChat): Promise<PullRequestView> {
    const status = await statusOf(open);
    const entry = entryOf(open.sessionName);
    return { ...status, autoFix: entry?.on === true, autoFixNote: entry?.note };
  }

  return {
    status: async () => view(chat()),

    suggest: async () => { const open = chat(); return suggestPullRequestText(open.folder, gitOf(open)); },

    /**
     * The assistant's draft of the title and description, from the commits and a diff summary. It
     * only fills the form: nothing is pushed or created until the user presses Create. Without a
     * model, or when it fails or answers badly, the plain draft from the commits is returned.
     */
    async draft(): Promise<{ title: string; body: string; fromModel: boolean }> {
      const open = chat();
      const input = await pullRequestDraftInput(open.folder, gitOf(open));
      if (!deps.ask) return { ...parsePrDraft('', input) };
      try {
        return parsePrDraft(await deps.ask(prDraftPrompt(input)), input);
      } catch {
        return parsePrDraft('', input);
      }
    },

    /** Push and create. Refused while the assistant is still working on the files. */
    async create(input: unknown): Promise<CreatePullRequestOutcome> {
      const open = chat();
      if (open.processing) throw new Error('Wait for the current task to finish before opening a pull request.');
      const raw = (input && typeof input === 'object' ? input : {}) as { title?: unknown; body?: unknown; draft?: unknown };
      const result = await createPullRequest(open.folder, { title: raw.title, body: raw.body, draft: raw.draft }, gitOf(open));
      if (result.status === 'created') {
        try { deps.onCreated?.(open.sessionName, result.pullRequest); } catch { /* see statusOf */ }
      }
      // Only https pages of the repository's own host are ever opened.
      if (result.status === 'open-page' && result.url.startsWith('https://')) deps.openExternal(result.url);
      return { result, view: await view(open) };
    },

    /** The user's answer for a server FlexCrew could not name; the status is read again with it. */
    async setHostKind(host: unknown, kind: unknown): Promise<PullRequestView> {
      const open = chat();
      const answer = parseHostKindAnswer(host, kind);
      deps.rememberHostKind(answer.host, answer.kind);
      return view(open);
    },

    async mergeWhenReady(): Promise<PullRequestView> {
      const open = chat();
      await enableMergeWhenReady(open.folder, gitOf(open));
      return view(open);
    },

    async setAutoFix(on: unknown): Promise<PullRequestView> {
      if (typeof on !== 'boolean') throw new Error('Invalid setting.');
      const open = chat();
      const status = await statusOf(open);
      const key = autoFixKey(open.sessionName, status.pullRequest?.url);
      // Turning it on again starts a fresh count of attempts.
      autoFix.set(key, { on, state: on ? emptyAutoFixState() : autoFix.get(key)?.state ?? emptyAutoFixState() });
      return view(open);
    },

    forget(sessionName: string): void {
      for (const key of [...autoFix.keys()]) if (key.startsWith(`${sessionName}\n`)) autoFix.delete(key);
      shown.delete(sessionName);
    },

    /**
     * One look at the open chat's pull request. Sends at most one message, and never while the
     * chat is working (its own push would otherwise be answered with a stale failure).
     */
    async poll(): Promise<'idle' | 'sent' | 'stopped'> {
      const open = deps.current();
      const entry = open ? entryOf(open.sessionName) : undefined;
      const archiveOnMerge = deps.archiveOnMerge?.() === true && !!deps.archive;
      if (!open || (!entry?.on && !archiveOnMerge) || open.processing || polling) return 'idle';
      polling = true;
      try {
        const evidence = entry?.on ? await pullRequestEvidence(open.folder, gitOf(open)) : null;
        // The branch now has another pull request: this switch was for the one before, so nothing is sent.
        if (evidence && evidence.pullRequest.url !== shown.get(open.sessionName)) {
          shown.set(open.sessionName, evidence.pullRequest.url);
          return 'idle';
        }
        if (!entry?.on) {
          // Only "archive on merge" is on: look at the pull request and nothing else.
          const found = (await statusOf(open)).pullRequest;
          if (found?.state === 'merged') {
            await deps.archive!(open.sessionName);
            deps.notify(open.sessionName, 'The pull request was merged, so this chat was archived. Its worktree is kept until you remove it.');
            return 'stopped';
          }
          return 'idle';
        }
        if (!evidence) {
          // Evidence exists only for an open pull request: a merged or closed one ends auto-fix and
          // tells the user (the chat is never archived for them; its worktree may hold work).
          const ended = (await pullRequestStatus(open.folder, gitOf(open))).pullRequest;
          if (ended && ended.state !== 'open' && ended.url === shown.get(open.sessionName)) {
            entry.on = false;
            if (ended.state === 'merged' && archiveOnMerge) {
              await deps.archive!(open.sessionName);
              entry.note = 'The pull request was merged, so this chat was archived. Its worktree is kept until you remove it.';
            } else {
              entry.note = ended.state === 'merged' ? 'The pull request was merged. You can archive this chat.' : 'The pull request was closed.';
            }
            deps.notify(open.sessionName, entry.note);
            return 'stopped';
          }
          return 'idle';
        }
        const decision = decideAutoFix(entry.state, evidence.pullRequest.url, evidence);
        entry.state = decision.state;
        if (decision.action === 'send') {
          // The chat may have changed or started working while the host was asked.
          const still = deps.current();
          if (!still || still.sessionName !== open.sessionName || still.processing) return 'idle';
          deps.sendToChat(open.sessionName, decision.message);
          return 'sent';
        }
        if (decision.action === 'stop') {
          entry.on = false;
          entry.note = decision.reason;
          deps.notify(open.sessionName, decision.reason);
          return 'stopped';
        }
        return 'idle';
      } catch {
        // A network or CLI hiccup: try again at the next poll.
        return 'idle';
      } finally {
        polling = false;
      }
    },
  };
}

export type PullRequestHost = ReturnType<typeof createPullRequestHost>;
