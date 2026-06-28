/**
 * Shared "hide the native browser page" requests.
 *
 * The embedded browser is a native view drawn above the app's DOM, so it swallows
 * the mouse while a drag crosses it and hides any menu that overlaps it. Anything
 * that needs the DOM on top for a moment (a resize drag, a dropdown) registers a
 * reason here; the browser pane occludes (hides, without detaching or pausing the agent) its page while any reason is active.
 */
const reasons = new Set<string>();
const listeners = new Set<() => void>();
let covered = false;

export function subscribeBrowserViewCover(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isBrowserViewCovered(): boolean {
  return covered;
}

/** Add or remove one reason for hiding the page. Idempotent per reason. */
export function setBrowserViewCover(reason: string, active: boolean): void {
  if (active) reasons.add(reason);
  else reasons.delete(reason);
  const next = reasons.size > 0;
  if (next === covered) return;
  covered = next;
  listeners.forEach((listener) => listener());
}
