import type { BrowserTarget } from './urlGuard.js';

/** Why a navigation needs the user's approval before it happens. */
export type BrowserApprovalReason = 'first-open' | 'local-address';

interface ChatAccess {
  opened: boolean;
  localHosts: Set<string>;
}

/**
 * What each chat's background browser has been approved to do. The first page a chat opens is
 * approved by the user, and so is every address on this computer or the local network (the agent
 * testing a dev server), host by host. Public sites after the first open need no further approval.
 */
export class BrowserAccessPolicy {
  private readonly chats = new Map<string, ChatAccess>();

  /** The approval this navigation needs, or null when the chat is already allowed to make it. */
  approvalNeeded(sessionName: string, target: BrowserTarget): BrowserApprovalReason | null {
    const access = this.chats.get(sessionName);
    if (target.local && !access?.localHosts.has(target.host)) return 'local-address';
    return access?.opened ? null : 'first-open';
  }

  /** Record that the user approved this navigation. */
  recordApproval(sessionName: string, target: BrowserTarget): void {
    const access = this.chats.get(sessionName) ?? { opened: false, localHosts: new Set<string>() };
    access.opened = true;
    if (target.local) access.localHosts.add(target.host);
    this.chats.set(sessionName, access);
  }

  /** Whether the chat has opened a page with the user's approval. */
  hasOpened(sessionName: string): boolean {
    return this.chats.get(sessionName)?.opened === true;
  }

  /** Whether the user approved this local host for the chat (used by the host's request filter). */
  isLocalHostAllowed(sessionName: string, host: string): boolean {
    return this.chats.get(sessionName)?.localHosts.has(host) === true;
  }

  /** Drop a chat's approvals (the chat was deleted). */
  forget(sessionName: string): void {
    this.chats.delete(sessionName);
  }
}
