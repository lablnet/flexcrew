import type { PullRequestHost } from './pullRequestHost.js';

const POLL_MS = 60_000;

/** Looks at the open chat's pull request once a minute while auto-fix is on. */
export function startPullRequestMonitor(host: Pick<PullRequestHost, 'poll'>, intervalMs: number = POLL_MS): () => void {
  const timer = setInterval(() => { void host.poll(); }, intervalMs);
  // Polling must never keep the app alive.
  timer.unref?.();
  return () => clearInterval(timer);
}
