import type { BrowserEngine } from '../../../types/backgroundBrowser.js';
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
 * The built-in browser and the user's own Chrome are approved apart: Chrome has the user's sign-ins.
 */
export class BrowserAccessPolicy {
  private readonly chats = new Map<string, Partial<Record<BrowserEngine, ChatAccess>>>();

  private access(sessionName: string, engine: BrowserEngine): ChatAccess | undefined {
    return this.chats.get(sessionName)?.[engine];
  }

  /** The approval this navigation needs, or null when the chat is already allowed to make it. */
  approvalNeeded(sessionName: string, target: BrowserTarget, engine: BrowserEngine = 'built-in'): BrowserApprovalReason | null {
    const access = this.access(sessionName, engine);
    if (target.local && !access?.localHosts.has(target.host)) return 'local-address';
    return access?.opened ? null : 'first-open';
  }

  /** Record that the user approved this navigation. */
  recordApproval(sessionName: string, target: BrowserTarget, engine: BrowserEngine = 'built-in'): void {
    const access = this.access(sessionName, engine) ?? { opened: false, localHosts: new Set<string>() };
    access.opened = true;
    if (target.local) access.localHosts.add(target.host);
    this.chats.set(sessionName, { ...this.chats.get(sessionName), [engine]: access });
  }

  /** Whether the chat has opened a page with the user's approval. */
  hasOpened(sessionName: string, engine: BrowserEngine = 'built-in'): boolean {
    return this.access(sessionName, engine)?.opened === true;
  }

  /** Whether the user approved this local host for the chat (used by the host's request filter). */
  isLocalHostAllowed(sessionName: string, host: string, engine: BrowserEngine = 'built-in'): boolean {
    return this.access(sessionName, engine)?.localHosts.has(host) === true;
  }

  /** Drop a chat's approvals (the chat was deleted). */
  forget(sessionName: string): void {
    this.chats.delete(sessionName);
  }
}
