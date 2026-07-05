import type { BackgroundBrowser } from '../../../types/backgroundBrowser.js';
import { BrowserAccessPolicy } from './accessPolicy.js';

let browser: BackgroundBrowser | null = null;
const policy = new BrowserAccessPolicy();

/** Install or remove the host's background browser, keeping core free of Electron. */
export function setBackgroundBrowser(next: BackgroundBrowser | null): void {
  browser = next;
}

export function getBackgroundBrowser(): BackgroundBrowser | null {
  return browser;
}

/** The one record of what each chat has approved; shared by the agent tool and the host's request filter. */
export function getBrowserAccessPolicy(): BrowserAccessPolicy {
  return policy;
}
