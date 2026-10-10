import * as fs from 'node:fs';
import { ZERO_USAGE, parseUsageTotals, type UsageTotals } from './usageBudget.js';
import { writeFileAtomicSync } from '../../utils/atomicFile.js';

/** Chats remembered on disk; the ones used longest ago are dropped first. */
const KEEP_CHATS = 500;

/** Longest chat name kept; a longer key in the file is not one of ours. */
const MAX_NAME_LENGTH = 200;

const isChatName = (name: string): boolean => name.length > 0 && name.length <= MAX_NAME_LENGTH;

function clean(raw: unknown): Map<string, UsageTotals> {
  const chats = new Map<string, UsageTotals>();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return chats;
  for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
    const usage = parseUsageTotals(value);
    if (isChatName(name) && usage) chats.set(name, usage);
  }
  return chats;
}

/**
 * What each chat has used in total, kept across restarts. Without it a chat's "used so far" and
 * its per-chat spending limit started again from zero every time the app was restarted. A corrupt
 * or missing file counts as no usage, and a failed write never breaks a turn.
 */
export class SessionUsageStore {
  /** In order of last use, oldest first. */
  private readonly chats: Map<string, UsageTotals>;

  constructor(private readonly file: string) {
    this.chats = this.read();
  }

  /** The chat's total so far; zero for a chat that has used nothing. */
  get(sessionName: string): UsageTotals {
    return this.chats.get(sessionName) ?? ZERO_USAGE;
  }

  /**
   * Record the chat's new total.
   *
   * @param sessionName The chat
   * @param usage Its total so far (not the amount to add)
   */
  set(sessionName: string, usage: UsageTotals): void {
    const total = parseUsageTotals(usage);
    if (!isChatName(sessionName) || !total) return;
    // Re-inserting moves the chat to the end, so the least recently used chat is always first.
    this.chats.delete(sessionName);
    this.chats.set(sessionName, total);
    while (this.chats.size > KEEP_CHATS) this.chats.delete(this.chats.keys().next().value as string);
    this.write();
  }

  /** The chat was deleted: nothing about it stays. */
  forget(sessionName: string): void {
    if (this.chats.delete(sessionName)) this.write();
  }

  private read(): Map<string, UsageTotals> {
    try {
      return clean(JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch {
      return new Map();
    }
  }

  private write(): void {
    try {
      writeFileAtomicSync(this.file, JSON.stringify(Object.fromEntries(this.chats)));
    } catch {
      // Usage tracking must never break a turn; the totals stay correct in memory.
    }
  }
}
