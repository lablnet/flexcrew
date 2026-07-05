import type { Browser, BrowserContext, Locator, Page } from 'playwright-core';
import type { AppElementTarget, AppPageInfo, AppScreenshot, AppSnapshot } from '../../../types/appControl.js';
import type { CdpClient, CdpClientEvents, CdpConnector } from '../ports.js';
import { AppControlError } from '../errors.js';

type AriaRole = Parameters<Page['getByRole']>[0];

const REF_PATTERN = /\[ref=([A-Za-z0-9]+)\]/g;
/** JPEG qualities tried in order until the screenshot fits the byte cap. */
const SCREENSHOT_QUALITIES = [70, 45, 25] as const;

/** `playwright-core` is loaded on first use so core still starts where it is not installed. */
async function loadChromium() {
  try {
    return (await import('playwright-core')).chromium;
  } catch (error) {
    // This is a FlexCrew installation problem, not something to fix in the user's project.
    throw new AppControlError(
      `app_control could not load its "playwright-core" dependency from the FlexCrew installation (${error instanceof Error ? error.message.split('\n')[0] : String(error)}). ` +
        'Do not try to install it into the workspace; tell the user that FlexCrew needs to be reinstalled or rebuilt.'
    );
  }
}

/** CDP client backed by Playwright's `connectOverCDP`. Holds no rules; those live in `AppSession`. */
class PlaywrightCdpClient implements CdpClient {
  private readonly ids = new Map<Page, string>();
  private counter = 0;
  private closing = false;

  constructor(
    private readonly browser: Browser,
    private readonly events: CdpClientEvents
  ) {
    for (const context of browser.contexts()) this.watchContext(context);
    browser.on('disconnected', () => {
      if (!this.closing) events.onDisconnected();
    });
  }

  private watchContext(context: BrowserContext): void {
    for (const page of context.pages()) this.watchPage(page);
    context.on('page', (page) => this.watchPage(page));
  }

  private watchPage(page: Page): void {
    if (this.ids.has(page)) return;
    const id = `page_${++this.counter}`;
    this.ids.set(page, id);
    page.on('close', () => this.ids.delete(page));
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) this.events.onNavigated(id);
    });
    page.on('console', (message) =>
      this.events.onLog({ kind: 'console', pageId: id, level: message.type(), text: message.text() })
    );
    page.on('pageerror', (error) =>
      this.events.onLog({ kind: 'console', pageId: id, level: 'pageerror', text: error.message })
    );
    page.on('response', (response) =>
      this.events.onLog({
        kind: 'network',
        pageId: id,
        level: String(response.status()),
        text: `${response.request().method()} ${response.url()}`,
      })
    );
    page.on('requestfailed', (request) =>
      this.events.onLog({
        kind: 'network',
        pageId: id,
        level: 'failed',
        text: `${request.method()} ${request.url()} (${request.failure()?.errorText ?? 'failed'})`,
      })
    );
  }

  private page(pageId: string): Page {
    for (const [page, id] of this.ids) if (id === pageId && !page.isClosed()) return page;
    throw new AppControlError(`Page "${pageId}" is closed. Use action "list_pages".`);
  }

  private locator(page: Page, target: AppElementTarget): Locator {
    if ('ref' in target) return page.getByRef(target.ref);
    return page.getByRole(target.role as AriaRole, target.name ? { name: target.name } : undefined);
  }

  async listPages(): Promise<AppPageInfo[]> {
    // Contexts created after connecting (new windows in some apps) are picked up here.
    for (const context of this.browser.contexts()) this.watchContext(context);
    const pages: AppPageInfo[] = [];
    for (const [page, id] of this.ids) {
      if (page.isClosed()) continue;
      pages.push({ id, url: page.url(), title: await page.title().catch(() => '') });
    }
    return pages;
  }

  async snapshot(pageId: string, options: { timeoutMs: number }): Promise<AppSnapshot> {
    const page = this.page(pageId);
    const tree = await page.ariaSnapshot({ mode: 'ai', timeout: options.timeoutMs });
    const text = await page.evaluate(() => document.body?.innerText ?? '').catch(() => '');
    return {
      url: page.url(),
      title: await page.title().catch(() => ''),
      tree,
      refs: [...tree.matchAll(REF_PATTERN)].map((match) => match[1]),
      text,
    };
  }

  async screenshot(pageId: string, options: { fullPage: boolean; maxBytes: number }): Promise<AppScreenshot> {
    const page = this.page(pageId);
    for (const quality of SCREENSHOT_QUALITIES) {
      // `scale: css` keeps HiDPI windows at their logical size instead of 2-3x the pixels.
      const buffer = await page.screenshot({ type: 'jpeg', quality, fullPage: options.fullPage, scale: 'css' });
      if (buffer.byteLength <= options.maxBytes) {
        return { mimeType: 'image/jpeg', base64: buffer.toString('base64') };
      }
    }
    throw new AppControlError(
      options.fullPage
        ? 'The full-page screenshot is too large. Take one without full_page, or use action "snapshot".'
        : 'The screenshot is too large. Use action "snapshot" instead.'
    );
  }

  async click(pageId: string, target: AppElementTarget, options: { timeoutMs: number; double: boolean }): Promise<void> {
    const locator = this.locator(this.page(pageId), target);
    if (options.double) await locator.dblclick({ timeout: options.timeoutMs });
    else await locator.click({ timeout: options.timeoutMs });
  }

  async type(
    pageId: string,
    target: AppElementTarget | undefined,
    text: string,
    options: { timeoutMs: number; clear: boolean }
  ): Promise<void> {
    const page = this.page(pageId);
    if (!target) {
      await page.keyboard.type(text);
      return;
    }
    const locator = this.locator(page, target);
    if (options.clear) await locator.fill(text, { timeout: options.timeoutMs });
    else await locator.pressSequentially(text, { timeout: options.timeoutMs });
  }

  async press(pageId: string, target: AppElementTarget | undefined, key: string, options: { timeoutMs: number }): Promise<void> {
    const page = this.page(pageId);
    if (target) await this.locator(page, target).press(key, { timeout: options.timeoutMs });
    else await page.keyboard.press(key);
  }

  async select(pageId: string, target: AppElementTarget, values: readonly string[], options: { timeoutMs: number }): Promise<void> {
    await this.locator(this.page(pageId), target).selectOption([...values], { timeout: options.timeoutMs });
  }

  async evaluate(pageId: string, expression: string): Promise<unknown> {
    return this.page(pageId).evaluate(expression);
  }

  async waitFor(pageId: string, condition: { text?: string; selector?: string }, options: { timeoutMs: number }): Promise<void> {
    const page = this.page(pageId);
    const locator = condition.selector ? page.locator(condition.selector) : page.getByText(condition.text ?? '');
    await locator.first().waitFor({ state: 'visible', timeout: options.timeoutMs });
  }

  async close(): Promise<void> {
    this.closing = true;
    // For a CDP connection this only disconnects; it does not close the app.
    await this.browser.close();
  }
}

/** Connects to an app's DevTools endpoint on 127.0.0.1 through `playwright-core` (no bundled browser needed). */
export const playwrightCdpConnector: CdpConnector = {
  async connect(port, events, options) {
    const chromium = await loadChromium();
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: options.timeoutMs });
    return new PlaywrightCdpClient(browser, events);
  },
};
