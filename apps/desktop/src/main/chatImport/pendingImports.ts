import { randomUUID } from 'node:crypto';
import type { ParsedChatExport } from '@flexcrew/core/types/chatImport.js';

/** How long a previewed export waits for the user to confirm before it is dropped from memory. */
const PENDING_TTL_MS = 30 * 60_000;

/**
 * The one export the user has previewed but not yet imported. The parsed conversations stay in
 * the host; the renderer only holds an opaque token, so it can confirm an import but can never
 * supply conversation content itself. Choosing another file replaces the pending one.
 */
export class PendingChatImports {
  private pending: { token: string; fileName: string; parsed: ParsedChatExport; expiresAt: number } | null = null;
  private expiry: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly now: () => number = Date.now) {}

  /** Keep a parsed export and return the token that confirms it. It is dropped after PENDING_TTL_MS. */
  hold(parsed: ParsedChatExport, fileName: string): string {
    const token = randomUUID();
    this.set({ token, fileName, parsed, expiresAt: this.now() + PENDING_TTL_MS });
    return token;
  }

  /** Replace the pending export and (re)arm the timer that frees it, even if the renderer forgets it. */
  private set(next: PendingChatImports['pending']): void {
    if (this.expiry) clearTimeout(this.expiry);
    this.expiry = null;
    this.pending = next;
    if (next) {
      this.expiry = setTimeout(() => this.discard(next.token), PENDING_TTL_MS);
      this.expiry.unref?.();
    }
  }

  /** The export for `token`, removed so it can be imported only once. Throws when unknown or expired. */
  take(token: unknown): { parsed: ParsedChatExport; fileName: string } {
    const pending = this.pending;
    if (typeof token !== 'string' || !pending || pending.token !== token) throw new Error('Choose the export file again.');
    this.set(null);
    if (this.now() > pending.expiresAt) throw new Error('This preview has expired. Choose the export file again.');
    return { parsed: pending.parsed, fileName: pending.fileName };
  }

  /** Drop the pending export (the user cancelled). Ignores a token that is not the pending one. */
  discard(token: unknown): void {
    if (this.pending && this.pending.token === token) this.set(null);
  }
}
