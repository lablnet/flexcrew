import type { WebContents } from 'electron';

/** DOM readiness is sufficient; slow images/analytics must not block extraction. */
export async function navigateToDocument(
  contents: Pick<WebContents, 'on' | 'removeListener' | 'loadURL' | 'stop'>,
  url: string,
  check: () => void = () => {},
  timeoutMs = 90000
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let finished = false;
    let timeout: ReturnType<typeof setTimeout>;
    let polling: ReturnType<typeof setInterval>;
    /** Settle navigation exactly once and always remove event listeners and timers. */
    const finish = (error?: unknown) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      clearInterval(polling);
      contents.removeListener('dom-ready', ready);
      contents.removeListener('did-fail-load', failed);
      contents.removeListener('did-fail-provisional-load', failed);
      if (error) reject(error);
      else resolve();
    };
    /** Accept DOM readiness only while the operation still owns browser control. */
    const ready = () => {
      try {
        check();
        finish();
      } catch (error) {
        finish(error);
      }
    };
    /** Fail before Chromium's generated error page emits its own DOM-ready event. */
    const failed = (
      _event: Electron.Event,
      code: number,
      description: string,
      _url: string,
      mainFrame: boolean
    ) => {
      if (mainFrame && code !== -3)
        finish(new Error(`${description} (${code}) loading the requested page.`));
    };
    contents.on('dom-ready', ready);
    contents.on('did-fail-load', failed);
    contents.on('did-fail-provisional-load', failed);
    timeout = setTimeout(() => {
      finish(
        new Error(
          'The page did not become ready within 90 seconds. Check the connection and retry.'
        )
      );
      contents.stop();
    }, timeoutMs);
    polling = setInterval(() => {
      try {
        check();
      } catch (error) {
        finish(error);
        contents.stop();
      }
    }, 100);
    try {
      check();
      // A page can be usable while loadURL still waits for slow subresources.
      contents.loadURL(url).then(ready, (error) => {
        try {
          check();
          finish(error);
        } catch (interrupted) {
          finish(interrupted);
        }
      });
    } catch (error) {
      finish(error);
    }
  });
}
