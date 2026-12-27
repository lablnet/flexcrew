import type { IpcMainInvokeEvent, WebContents } from 'electron';
import { AGENT_OVERLAY_URL } from './browser/agentOverlayPage.js';
import { REGION_OVERLAY_URL } from './capture/regionOverlayPage.js';

/**
 * Trust scopes for FlexCrew-owned renderers.
 * - `application`: the primary app window; may call every registered IPC route.
 * - `crew`: the floating Desktop Crew companion; may call only the routes its preload exposes.
 * - `capture`: the screenshot region overlay; may only report the dragged rectangle or a cancel.
 * - `chat-window`: a window that shows one chat; may only read, write to and stop the chat it is
 *   bound to (the host decides which chat from the window, never from a name the page sends).
 * - `flex-pilot-bar`: the Flex Pilot bar; may run, answer and stop Flex Pilot, use dictation and
 *   read-aloud, and ask the app window to open Settings or a chat with a draft in it.
 * - `agent-overlay`: the layer above a browser page; may only ask for control of the page below it.
 */
export type TrustScope = 'application' | 'crew' | 'capture' | 'chat-window' | 'flex-pilot-bar' | 'agent-overlay';

/**
 * Exactly the channels `preload/crew.ts` invokes. Keep the two in sync: anything else from the
 * Crew window is refused even though the window itself is trusted.
 */
export const CREW_ALLOWED_CHANNELS: ReadonlySet<string> = new Set([
  'crew:get-state',
  'crew:set-interactive',
  'crew:move-by',
  'crew:snap-position',
  'crew:set-visible',
  'crew:focus-main',
  'crew:quick-prompt',
  'crew:trigger-action',
  'crew:resolve-approval',
  'voice:transcribe',
]);

/** Exactly the channels `preload/capture.ts` invokes. Keep the two in sync. */
export const CAPTURE_ALLOWED_CHANNELS: ReadonlySet<string> = new Set(['capture:region-done', 'capture:region-cancel']);

/** Exactly the channels `preload/agentOverlay.ts` invokes. Keep the two in sync. */
export const AGENT_OVERLAY_ALLOWED_CHANNELS: ReadonlySet<string> = new Set(['agent-overlay:take-control']);

/** Exactly the channels `preload/chatWindow.ts` invokes. Keep the two in sync. */
export const CHAT_WINDOW_ALLOWED_CHANNELS: ReadonlySet<string> = new Set([
  'chat-window:state',
  'chat-window:send',
  'chat-window:steer',
  'chat-window:withdraw-steer',
  'chat-window:stage',
  'chat-window:interrupt',
  'chat-window:approve',
  'chat-window:open-in-app',
]);

/**
 * Exactly the channels `preload/flexPilotBar.ts` invokes. Keep the two in sync. Notes, settings and
 * a call's own routes are not here: the bar changes nothing but its own run.
 */
export const FLEX_PILOT_BAR_ALLOWED_CHANNELS: ReadonlySet<string> = new Set([
  'flex-pilot:state',
  'flex-pilot:start',
  'flex-pilot:stop',
  'flex-pilot:answer',
  'flex-pilot:hold',
  'flex-pilot:steer',
  'flex-pilot:readiness',
  'flex-pilot:history',
  'flex-pilot:history-clear',
  'flex-pilot:replay',
  'flex-pilot:usage',
  'flex-pilot:tasks',
  'flex-pilot:task-queue',
  'flex-pilot:task-start',
  'flex-pilot:task-remove',
  'flex-pilot:routines',
  'flex-pilot:routine-save',
  'flex-pilot:routine-remove',
  'flex-pilot:routine-rename',
  'flex-pilot-bar:hide',
  'flex-pilot-bar:resize',
  'flex-pilot-bar:open-settings',
  'flex-pilot-bar:continue-in-chat',
  'flex-pilot-bar:copy',
  'flex-pilot-bar:welcome-facts',
  'flex-pilot-bar:open-fix',
  'voice:transcribe',
  'voice:synthesize',
]);

const trusted = new Map<number, TrustScope>();

/** Register an application-owned renderer for privileged IPC and revoke it on destruction. */
export function trustApplicationContents(contents: WebContents, scope: TrustScope = 'application'): void {
  trusted.set(contents.id, scope);
  contents.once('destroyed', () => trusted.delete(contents.id));
}

/** Trust scope of a WebContents, or `null` for remote pages and unknown senders. */
export function trustScopeOf(contents: WebContents | null | undefined): TrustScope | null {
  return contents ? trusted.get(contents.id) ?? null : null;
}

/** Whether a WebContents is the primary FlexCrew application renderer (never remote pages or the Crew). */
export function isTrustedApplicationContents(contents: WebContents | null | undefined): boolean {
  return trustScopeOf(contents) === 'application';
}

/** Whether a WebContents is any FlexCrew-owned renderer (application or Desktop Crew). */
export function isTrustedFlexCrewContents(contents: WebContents | null | undefined): boolean {
  return trustScopeOf(contents) !== null;
}

/**
 * Whether a frame's address is one of our bundled pages (`file:`) or the development server's origin.
 * The screenshot overlay and the browser's agent overlay have pages built in memory: in their scopes a `data:`
 * page is ours too, since each loads only its own page and refuses every navigation and new window.
 */
export function isFrameUrlTrusted(url: string | undefined, devOrigin?: string, scope?: TrustScope | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if ((scope === 'capture' || scope === 'agent-overlay') && parsed.protocol === 'data:') return true;
    return parsed.protocol === 'file:' || (!!devOrigin && parsed.origin === new URL(devOrigin).origin);
  } catch {
    return false;
  }
}

/**
 * Whether a frame of a window in `scope` still shows the page that window was opened with.
 * The screenshot overlay and the layer above the agent's browser page each show one fixed page given
 * as a `data:` URL, so each is trusted only while its address is exactly its own page; neither is ever
 * trusted on a `file:` page or the dev server, and no other scope ever trusts a `data:` page. Every other scope must show one of our bundled pages.
 */
export function isSenderPageTrusted(scope: TrustScope | null, url: string | undefined, devOrigin?: string): boolean {
  if (!scope) return false;
  if (scope === 'capture') return url === REGION_OVERLAY_URL;
  if (scope === 'agent-overlay') return url === AGENT_OVERLAY_URL;
  return isFrameUrlTrusted(url, devOrigin);
}

/** Pure channel policy: the application may use every route, the Crew only its allowlist. */
export function isChannelAllowedForScope(scope: TrustScope | null, channel: string | undefined): boolean {
  if (scope === 'application') return true;
  if (scope === 'crew') return !!channel && CREW_ALLOWED_CHANNELS.has(channel);
  if (scope === 'capture') return !!channel && CAPTURE_ALLOWED_CHANNELS.has(channel);
  if (scope === 'agent-overlay') return !!channel && AGENT_OVERLAY_ALLOWED_CHANNELS.has(channel);
  if (scope === 'chat-window') return !!channel && CHAT_WINDOW_ALLOWED_CHANNELS.has(channel);
  if (scope === 'flex-pilot-bar') return !!channel && FLEX_PILOT_BAR_ALLOWED_CHANNELS.has(channel);
  return false;
}

/**
 * Reject embedded web pages, subframes, untrusted senders, and Crew calls outside its allowlist.
 * Callers that omit `channel` get application-only behaviour (fail closed for the Crew).
 */
export function assertApplicationSender(event: IpcMainInvokeEvent, channel?: string): void {
  const scope = trustScopeOf(event.sender);
  if (!scope || event.senderFrame !== event.sender.mainFrame) {
    throw new Error('IPC is available only to the application main frame.');
  }
  // The frame must still show its own page: a window that was navigated away is not trusted any more.
  if (!isSenderPageTrusted(scope, event.senderFrame?.url, process.env.ELECTRON_RENDERER_URL)) {
    throw new Error('IPC is available only to the application pages.');
  }
  if (!isChannelAllowedForScope(scope, channel)) {
    throw new Error(`IPC channel ${channel ?? '(unknown)'} is not available to this window.`);
  }
}
