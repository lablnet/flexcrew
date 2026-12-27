import type { BrowserController, DataHubAccessGate } from './datahubBrowser.js';

/**
 * Types for background browsing: the agent uses the chat's in-app browser page without the browser
 * pane being open. It is the same page the pane shows, so opening the pane reveals exactly what the
 * agent is doing. The host (desktop) implements `BackgroundBrowser`; core tools depend only on this
 * port.
 */

/** The browser an agent works in, chosen by the user in Settings: FlexCrew's own, or a tab in their own Chrome. */
export type BrowserEngine = 'chrome' | 'built-in';

/** One action on the chat's background page. Element targets come from the latest snapshot. */
export type BackgroundBrowserCommand =
  | { action: 'navigate'; url: string }
  | { action: 'snapshot' }
  | { action: 'screenshot' }
  | { action: 'click'; ref?: string; snapshot_id?: string; selector?: string }
  | { action: 'fill'; ref?: string; snapshot_id?: string; selector?: string; value: string }
  | { action: 'scroll'; pixels?: number }
  | { action: 'wait'; milliseconds?: number }
  | { action: 'back' }
  | { action: 'console_logs' }
  | { action: 'list_tabs' };

/** What the UI shows so background activity is never invisible to the user. */
export interface BackgroundBrowserState {
  sessionName: string;
  /** Which browser commands run in now; the built-in one when absent. */
  engine?: BrowserEngine;
  /** The chat has a browser page. */
  open: boolean;
  url: string;
  title: string;
  /** The page is on screen in the browser pane (or a popout); false while it works out of view. */
  inView: boolean;
  /** Who controls the page; while it is the user, the agent waits. */
  controller?: BrowserController;
  /** Automation is paused and needs Resume. */
  paused: boolean;
  /** The page needs the user (sign-in or CAPTCHA) before the agent can continue. */
  waitingForUser?: DataHubAccessGate;
}

export interface BackgroundBrowser {
  /** Run one command in the browser the user chose; the built-in one works out of view unless the pane is showing the page. Creates the page on first use. */
  command(sessionName: string, command: BackgroundBrowserCommand, signal?: AbortSignal): Promise<unknown>;
  /** Open the browser pane on the page so the user can watch or take over. */
  reveal(sessionName: string): void;
  state(sessionName: string): BackgroundBrowserState;
}
