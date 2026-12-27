import type { BrowserTemplateBuilder } from './browserTemplateBuilder.js';
import type { BrowserRun } from './browserRun.js';
import type { BrowserHandoff } from './browserHandoff.js';
import type { BrowserInputCapture } from './browserInput.js';
import type { BrowserWindow, WebContentsView } from 'electron';
import type { BrowserDeviceMode, DataHubBrowserState } from '@flexcrew/core/types/datahubBrowser.js';
import type { StepWrightStep } from '@flexcrew/core/types/datahub.js';

/** Per-chat state owned and disposed by DataHubBrowserService. */
export interface BrowserSession {
  tabId: string;
  profileId: string;
  profileName: string;
  consoleLogs: Array<{ level: string; text: string; timestamp: number }>;
  view: WebContentsView;
  detachedWindow?: BrowserWindow | null;
  emulatedDevice?: BrowserDeviceMode;
  emulatedWidth?: number;
  emulatedHeight?: number;
  networkReady: Promise<void>;
  proxyError?: Error;
  state: DataHubBrowserState;
  steps: StepWrightStep[];
  epoch: number;
  interactionEpoch: number;
  queue: Promise<unknown>;
  polling: boolean;
  driving: boolean;
  /** Mouse or key input is being sent right now, so the page must stay shielded until it is done. */
  sending?: boolean;
  running: boolean;
  run?: BrowserRun;
  handoff?: BrowserHandoff;
  builder?: BrowserTemplateBuilder;
  builderNavigation?: boolean;
  capture?: BrowserInputCapture;
  expectedInput?: { type: string; x?: number; y?: number; key?: string; expires: number };
  timer?: ReturnType<typeof setInterval>;
}
