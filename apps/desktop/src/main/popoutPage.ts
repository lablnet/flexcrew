import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface PopoutPageSource {
  /** The `popout.html` that ships with the app. */
  bundledFile: string;
  /** The development server's address, when running from it. */
  devOrigin?: string;
}

/**
 * Whether `url` is our own blank page that a popped-out pane is drawn into: exactly the bundled file
 * (not any `popout.html` elsewhere on the disk), or the dev server's own `/popout.html`.
 */
export function isPopoutPage(url: string, source: PopoutPageSource): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'file:') return resolve(fileURLToPath(parsed)) === resolve(source.bundledFile);
    return !!source.devOrigin && parsed.origin === new URL(source.devOrigin).origin && parsed.pathname === '/popout.html';
  } catch {
    return false;
  }
}
