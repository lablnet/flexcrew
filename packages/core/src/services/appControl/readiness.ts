import { AppControlError } from './errors.js';

const POLL_INTERVAL_MS = 250;

/**
 * Wait until the launched app answers on its debugging port.
 *
 * Fails fast instead of waiting out the timeout when the process has already exited or the turn was
 * stopped. Postcondition: `probe(port)` returned true at least once.
 */
export async function waitForDebugEndpoint(options: {
  port: number;
  timeoutMs: number;
  probe: (port: number) => Promise<boolean>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  hasExited: () => boolean;
  signal?: AbortSignal;
}): Promise<void> {
  const deadline = options.now() + options.timeoutMs;
  for (;;) {
    if (options.signal?.aborted) throw new AppControlError('The launch was stopped.');
    if (await options.probe(options.port)) return;
    if (options.hasExited()) {
      throw new AppControlError('The app exited before it opened its debugging port.');
    }
    if (options.now() >= deadline) {
      throw new AppControlError(
        `The app did not open its debugging port within ${Math.round(options.timeoutMs / 1000)}s. ` +
          'Check that the command really starts an Electron or Chromium app and passes the --remote-debugging-port flag through to it.'
      );
    }
    await options.sleep(POLL_INTERVAL_MS);
  }
}
