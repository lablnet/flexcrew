import { randomUUID } from 'node:crypto';
import { runBrowserDom } from './datahubDocument.js';
import type { NativeImage, WebContents } from 'electron';
import { sameInputContext } from './browserInput.js';
import type { BrowserSession } from './datahubBrowserSession.js';
import type { DataHubScreenshot } from '@flexcrew/core/types/datahubBrowser.js';

/** Capture a bounded PNG viewport, retrying briefly until its compositor frame is ready. */
export async function captureBrowserScreenshot(
  contents: WebContents,
  check: () => void,
  wait: (ms: number) => Promise<void>
): Promise<DataHubScreenshot> {
  check();
  if (!contents.getURL()) throw new Error('Open a page before taking a screenshot.');
  let screenshot: NativeImage | undefined;
  // A newly navigated page may finish loading before its first compositor frame.
  for (let attempt = 0; attempt < 3; attempt++) {
    check();
    try {
      screenshot = await contents.capturePage(undefined, { stayHidden: true, stayAwake: true });
      break;
    } catch (error) {
      if (attempt === 2) throw error;
      await wait(100 * (attempt + 1));
    }
  }
  check();
  if (!screenshot || screenshot.isEmpty())
    throw new Error('The browser did not return a screenshot.');
  const context = await runBrowserDom(contents, 'input_context');
  const viewport = screenshot.getSize();
  const scale = Math.min(1, 1600 / viewport.width, 1200 / viewport.height);
  if (scale < 1)
    screenshot = screenshot.resize({
      width: Math.max(1, Math.round(viewport.width * scale)),
      height: Math.max(1, Math.round(viewport.height * scale)),
      quality: 'good',
    });
  const size = screenshot.getSize();
  return {
    kind: 'screenshot',
    screenshot_id: randomUUID(),
    mimeType: 'image/png',
    dataUrl: screenshot.toDataURL(),
    url: contents.getURL(),
    title: contents.getTitle(),
    width: size.width,
    height: size.height,
    viewportWidth: context.width,
    viewportHeight: context.height,
  } satisfies DataHubScreenshot;
}

/** Capture and retain a one-use coordinate reference only while document/viewport identity is stable. */
export async function captureBrowserInput(
  entry: BrowserSession,
  check: () => void,
  wait: (ms: number) => Promise<void>
): Promise<DataHubScreenshot> {
  entry.capture = undefined;
  const context = await runBrowserDom(entry.view.webContents, 'input_context');
  const image = await captureBrowserScreenshot(entry.view.webContents, check, wait);
  check();
  if (!sameInputContext(context, await runBrowserDom(entry.view.webContents, 'input_context')))
    throw new Error('Page changed during capture. Take another screenshot.');
  entry.capture = { image, context, capturedAt: Date.now() };
  return image;
}
