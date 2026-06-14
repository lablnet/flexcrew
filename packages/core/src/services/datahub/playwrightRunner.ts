import { existsSync } from 'node:fs';
import type { Browser, Locator, Page } from 'playwright-core';
import type { TabTemplate } from '../../types/datahub.js';
import { DataHubPostProcessor } from './postProcessor.js';
import {
  executeNativeTemplates,
  validateBrowserUrl,
  type PageLocator,
  type TemplatePage,
} from './nativeTemplateExecutor.js';

const DEFAULT_TIMEOUT_MS = 10_000;

const CHROME_EXECUTABLE_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];

/** Convert a StepWright PageLocator into a Playwright selector string. */
export function toPlaywrightSelector(locator: PageLocator): string {
  const value = locator.value;
  if (!value || value.length > 1000) throw new Error('Invalid selector');
  switch (locator.type) {
    case 'xpath':
      return `xpath=${value}`;
    case 'id':
      return `[id="${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
    case 'class':
      return value
        .trim()
        .split(/\s+/)
        .map((name) => `.${name.replace(/([^\w-])/g, '\\$1')}`)
        .join('');
    case 'name':
      return `[name="${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
    default:
      return value;
  }
}

function resolveLocator(page: Page, locator: PageLocator): Locator {
  return page.locator(toPlaywrightSelector(locator));
}

/** Resolve a local Chromium/Chrome executable when Playwright's bundled browser is absent. */
function findBrowserExecutable(): string | undefined {
  const envPath =
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.CHROME_PATH || undefined;
  if (envPath && existsSync(envPath)) return envPath;
  return CHROME_EXECUTABLE_CANDIDATES.find((candidate) => existsSync(candidate));
}

/** Launch a headless (or headed) Chromium browser using Playwright or a local Chrome binary. */
export async function launchPlaywrightBrowser(headless = true): Promise<Browser> {
  const { chromium } = await import('playwright-core');
  const executablePath = findBrowserExecutable();
  try {
    if (executablePath) {
      return await chromium.launch({ headless, executablePath });
    }
    return await chromium.launch({ headless });
  } catch (primaryError) {
    if (!executablePath) {
      try {
        return await chromium.launch({ headless, channel: 'chrome' });
      } catch {
        // Fall through to report the original launch failure clearly.
      }
    }
    throw new Error(
      'StepWright runtime is unavailable. Install Google Chrome or run "npx playwright install chromium".',
      { cause: primaryError }
    );
  }
}

/** Adapt a Playwright Page to the shared DataHub TemplatePage contract. */
export function createPlaywrightTemplatePage(page: Page, signal?: AbortSignal): TemplatePage {
  const check = () => {
    if (signal?.aborted) throw new Error('Cancelled');
  };

  return {
    check,
    currentUrl: () => page.url(),
    baseUrl: () => page.evaluate(() => document.baseURI || location.href),
    async ready(locator, timeoutMs) {
      check();
      await resolveLocator(page, locator)
        .first()
        .waitFor({ state: 'attached', timeout: timeoutMs ?? DEFAULT_TIMEOUT_MS });
    },
    async navigate(url) {
      check();
      const valid = validateBrowserUrl(url);
      await page.goto(valid, { waitUntil: 'domcontentloaded' });
    },
    async click(locator) {
      check();
      await resolveLocator(page, locator).first().click();
    },
    async fill(locator, value) {
      check();
      await resolveLocator(page, locator).first().fill(value);
    },
    async extract(locator, type, attribute, timeoutMs) {
      check();
      if (timeoutMs) {
        await resolveLocator(page, locator)
          .first()
          .waitFor({ state: 'attached', timeout: timeoutMs })
          .catch(() => undefined);
      }
      return page.evaluate(
        ({ selectorType, selectorValue, dataType, attrName }) => {
          let nodes: Node[];
          if (selectorType === 'xpath') {
            const result = document.evaluate(
              selectorValue,
              document,
              null,
              XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
              null
            );
            nodes = Array.from({ length: Math.min(result.snapshotLength, 10000) }, (_, index) =>
              result.snapshotItem(index)
            ).filter((node): node is Node => node !== null);
          } else {
            const css =
              selectorType === 'id'
                ? '#' + CSS.escape(selectorValue)
                : selectorType === 'class'
                  ? selectorValue
                      .trim()
                      .split(/\s+/)
                      .map((name) => '.' + CSS.escape(name))
                      .join('')
                  : selectorType === 'name'
                    ? '[name="' + CSS.escape(selectorValue) + '"]'
                    : selectorValue;
            nodes = [...document.querySelectorAll(css)].slice(0, 10000);
          }

          return nodes.map((node) => {
            if (node instanceof HTMLInputElement && node.type.toLowerCase() === 'password') {
              throw new Error('Sensitive input values cannot be extracted.');
            }
            if (dataType === 'html') return node instanceof Element ? node.innerHTML : undefined;
            if (dataType === 'value') return 'value' in node ? (node as HTMLInputElement).value : undefined;
            if (dataType === 'href' || dataType === 'src') {
              return node instanceof Element ? node.getAttribute(dataType) : undefined;
            }
            if (dataType === 'attribute') {
              if (!attrName) throw new Error('Attribute name is required.');
              return node instanceof Element ? node.getAttribute(attrName) : undefined;
            }
            return (
              (node instanceof HTMLElement ? node.innerText : '') ||
              node.textContent ||
              ''
            ).trim();
          });
        },
        {
          selectorType: locator.type,
          selectorValue: locator.value,
          dataType: type,
          attrName: attribute,
        }
      );
    },
    async exists(locator) {
      check();
      return resolveLocator(page, locator)
        .first()
        .isVisible()
        .catch(() => false);
    },
    async scroll(pixels) {
      check();
      await page.evaluate((delta) => window.scrollBy(0, delta), pixels);
    },
    async wait(milliseconds) {
      check();
      await page.waitForTimeout(milliseconds);
    },
  };
}

/** Execute declarative StepWright templates in a standalone Playwright Chromium instance. */
export async function runPlaywrightTemplates(
  templates: TabTemplate[],
  options: {
    headless?: boolean;
    schema?: Record<string, 'string' | 'number' | 'boolean' | 'date'>;
    signal?: AbortSignal;
  } = {}
): Promise<Array<Record<string, unknown>>> {
  const browser = await launchPlaywrightBrowser(options.headless ?? true);
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const templatePage = createPlaywrightTemplatePage(page, options.signal);
    const rows = await executeNativeTemplates(templates, templatePage);
    return DataHubPostProcessor.normalizeRows(rows, options.schema);
  } finally {
    await browser.close();
  }
}
