import { recoverBrowserRead } from './browserRead.js';
import type { StepWrightStep } from '@flexcrew/core/types/datahub.js';
import type { TemplatePage } from '@flexcrew/core/services/datahub/nativeTemplateExecutor.js';
import type { BrowserSession } from './datahubBrowserSession.js';
import { evaluateBrowserDocument, runBrowserDom } from './datahubDocument.js';

export interface BrowserTarget {
  type?: string;
  value?: string;
  ref?: string;
  snapshot_id?: string;
}
interface PageHooks {
  drain(): Promise<void>;
  handoff(): Promise<boolean>;
  load(url: string, check: () => void): Promise<void>;
  record(step: Omit<StepWrightStep, 'id'>): void;
  publish(): void;
  /** Show the agent's cursor at a page point before it acts there. */
  pointAt?(point: { x: number; y: number }, action: 'click' | 'fill'): Promise<void>;
  cursorShown?(): boolean;
}
export interface BrowserPage extends TemplatePage {
  interact(
    action: string,
    locator: BrowserTarget,
    value?: string,
    milliseconds?: number
  ): Promise<void>;
}
/** Wait cooperatively so manual takeover and Stop are checked during delays. */
const delay = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/**
 * Adapt fixed browser DOM operations to the declarative template execution port.
 * Lifecycle, ownership, and serialization remain the browser service's responsibility.
 */
export function createBrowserPage(
  entry: BrowserSession,
  check: () => void,
  hooks: PageHooks
): BrowserPage {
  /** Poll cancellation/manual input while yielding between short bounded wait intervals. */
  const wait = async (ms: number) => {
    if (!Number.isFinite(ms) || ms < 0 || ms > 10000)
      throw new Error('Wait must be between 0 and 10000 ms.');
    const end = Date.now() + ms;
    do {
      check();
      await delay(Math.min(50, Math.max(0, end - Date.now())));
      await hooks.drain();
    } while (Date.now() < end);
    check();
  };
  /** Wait for document readiness after interaction without blocking on slow subresources. */
  const settle = async (milliseconds = 100) => {
    await wait(milliseconds);
    const end = Date.now() + 15000;
    while (
      await evaluateBrowserDocument(entry.view.webContents, "document.readyState === 'loading'")
    ) {
      if (Date.now() > end)
        throw new Error('Page document is still loading. Retry after it is ready.');
      await wait(100);
    }
  };
  /** Perform click/fill once, settle navigation, then record only permitted non-sensitive interaction. */
  const act = async (
    action: string,
    locator: BrowserTarget,
    value?: string,
    milliseconds = 100
  ) => {
    check();
    entry.driving = true;
    let result: any;
    try {
      if (hooks.pointAt && hooks.cursorShown?.() && (action === 'click' || action === 'fill')) {
        await hooks.pointAt(await runBrowserDom(entry.view.webContents, 'locate', { locator }), action);
        check();
      }
      result = await runBrowserDom(entry.view.webContents, action, { locator, value });
      await settle(milliseconds);
      await hooks.handoff();
      check();
    } finally {
      entry.driving = false;
    }
    if (result?.recordable !== false)
      hooks.record({
        action: action === 'fill' ? 'input' : 'click',
        object_type: (locator.ref ? 'css' : locator.type) as StepWrightStep['object_type'],
        object: locator.ref ? result?.selector : locator.value,
        value,
        wait: 300,
      });
  };
  return {
    check,
    currentUrl: () => entry.view.webContents.getURL(),
    baseUrl: () => evaluateBrowserDocument(entry.view.webContents, 'document.baseURI'),
    interact: act,
    progress: (message, details) => {
      entry.state.execution = {
        ...entry.state.execution,
        ...entry.run?.timing(),
        ...details,
        status: 'running',
        message,
      };
      hooks.publish();
    },
    navigate: async (url) => {
      check();
      entry.driving = true;
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          await hooks.load(url, check);
          if (!(await hooks.handoff())) break;
          if (attempt === 2)
            throw new Error(
              'Sign-in did not grant access to the requested URL. Check your account permissions.'
            );
          // Replay navigation after sign-in so redirects to account home do not change the extraction target.
        }
      } finally {
        entry.driving = false;
      }
      check();
      hooks.record({ action: 'navigate', value: url });
    },
    click: (locator) => act('click', locator),
    fill: (locator, value) => act('fill', locator, value),
    ready: async (locator, timeoutMs = 3000) => {
      await hooks.handoff();
      const end = Date.now() + Math.min(timeoutMs, 10000);
      while (
        !(await recoverBrowserRead(entry.view.webContents, check, settle, () =>
          runBrowserDom(entry.view.webContents, 'exists', { locator })
        ))
      ) {
        if (Date.now() >= end)
          throw new Error(
            'Target did not become visible and enabled. Inspect a fresh snapshot and repair the selector.'
          );
        await wait(100);
        await hooks.handoff();
      }
    },
    extract: async (locator, dataType, attribute, timeoutMs = 3000) => {
      check();
      // StepWright accepts CSS/XPath selectors with an /@attribute suffix.
      const match = locator.value.match(/\/@([\w:-]+)$/);
      if (dataType === 'attribute' && !attribute && match) {
        attribute = match[1];
        locator = { ...locator, value: locator.value.slice(0, -match[0].length) };
      }
      await hooks.handoff();
      const end = Date.now() + Math.min(timeoutMs, 10000);
      do {
        const rows = await recoverBrowserRead(entry.view.webContents, check, settle, () =>
          runBrowserDom(entry.view.webContents, 'extract', { locator, dataType, attribute })
        );
        if (rows.length || Date.now() >= end) return rows;
        await wait(100);
        await hooks.handoff();
      } while (true);
    },
    exists: (locator) =>
      recoverBrowserRead(entry.view.webContents, check, settle, () =>
        runBrowserDom(entry.view.webContents, 'exists', { locator })
      ),
    scroll: async (pixels) => {
      check();
      await runBrowserDom(entry.view.webContents, 'scroll', { pixels });
      await wait(150);
    },
    wait,
  };
}
