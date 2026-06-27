/**
 * Pure guards for Electron display-media (screen capture) requests.
 * Screen capture is granted ONLY to FlexCrew's own top-level application renderer — never to remote
 * DataHub pages, subframes (e.g. PDF previews) or the Desktop Crew — and only for a source the user
 * explicitly picked moments before.
 */

/**
 * URL-shape check: a top-level `file://` app page or a local dev-server page.
 * This alone is not sufficient; `decideDisplayCapture` also requires a trusted sender and, outside
 * development, refuses dev-server origins.
 */
export function isAllowedDisplayCaptureOrigin(frameUrl: string, isMainFrame: boolean): boolean {
  if (!isMainFrame || !frameUrl) return false;
  return (
    frameUrl.startsWith('file://') ||
    frameUrl.startsWith('http://localhost:') ||
    frameUrl.startsWith('http://127.0.0.1:')
  );
}

/** How long a source picked in the Screen Share picker stays valid for `getDisplayMedia()`. */
export const PENDING_SOURCE_TTL_MS = 10_000;

export interface PendingScreenSource {
  id: string;
  selectedAt: number;
}

export interface DisplayCaptureRequest {
  frameUrl: string;
  isMainFrame: boolean;
  /** Requesting WebContents is the trusted primary application renderer. */
  senderIsApplication: boolean;
  /** Running an unpackaged development build. */
  isDev: boolean;
  /** `ELECTRON_RENDERER_URL` in development; only its exact origin is accepted. */
  devServerUrl?: string;
}

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** Whether a display-media request may proceed to source selection. */
export function decideDisplayCapture(request: DisplayCaptureRequest): boolean {
  if (!request.senderIsApplication || !isAllowedDisplayCaptureOrigin(request.frameUrl, request.isMainFrame)) return false;
  if (request.frameUrl.startsWith('file://')) return true;
  // http://localhost pages are only ever the Vite dev server, and only in development.
  if (!request.isDev || !request.devServerUrl) return false;
  const devOrigin = originOf(request.devServerUrl);
  return !!devOrigin && originOf(request.frameUrl) === devOrigin;
}

/**
 * The explicitly picked source id, if it is still fresh. No fallback: without a fresh explicit
 * choice nothing is shared.
 */
export function freshPendingSourceId(pending: PendingScreenSource | null, now: number): string | null {
  if (!pending) return null;
  return now - pending.selectedAt <= PENDING_SOURCE_TTL_MS ? pending.id : null;
}
