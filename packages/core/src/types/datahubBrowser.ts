import { z } from 'zod';
import type { DataHubBuilderState } from './datahubBuilder.js';
import type { TabTemplate } from './datahub.js';
import type { BrowserBackendMode, SitePermissionPolicy } from './browserProfiles.js';

export type BrowserDeviceMode = 'desktop' | 'tablet' | 'mobile';

export const BrowserDevicePresetDimensions: Record<BrowserDeviceMode, { width: number; height: number; userAgent?: string; isMobile: boolean; hasTouch: boolean }> = {
  desktop: {
    width: 1280,
    height: 800,
    isMobile: false,
    hasTouch: false,
  },
  tablet: {
    width: 768,
    height: 1024,
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
    isMobile: true,
    hasTouch: true,
  },
  mobile: {
    width: 375,
    height: 812,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
    isMobile: true,
    hasTouch: true,
  },
};

export const BrowserCommandSchema = z.object({
  action: z.enum([
    'navigate',
    'snapshot',
    'screenshot',
    'click',
    'fill',
    'scroll',
    'wait',
    'back',
    'mouse_move',
    'mouse_click',
    'mouse_drag',
    'mouse_scroll',
    'press_key',
    'type_text',
    'resize',
    'popout',
    'console_logs',
    'network_requests',
    'list_tabs',
  ]),
  device: z.enum(['desktop', 'tablet', 'mobile']).optional().describe('Emulate a device preset: desktop (1280x800), tablet (768x1024), or mobile (375x812)'),
  width: z.number().int().min(200).max(10000).optional().describe('Custom viewport width in CSS pixels (for resize action)'),
  height: z.number().int().min(200).max(10000).optional().describe('Custom viewport height in CSS pixels (for resize action)'),
  poppedOut: z.boolean().optional().describe('Whether the browser window should be popped out into a detached window or docked'),
  url: z.string().url().optional(),
  screenshot_id: z
    .string()
    .max(100)
    .optional()
    .describe(
      'Required for mouse actions; use the latest screenshot ID and image pixel coordinates'
    ),
  x: z.number().finite().min(0).max(20000).optional(),
  y: z.number().finite().min(0).max(20000).optional(),
  end_x: z
    .number()
    .finite()
    .min(0)
    .max(20000)
    .optional()
    .describe('Drag destination in screenshot image pixels'),
  end_y: z.number().finite().min(0).max(20000).optional(),
  button: z.enum(['left', 'middle', 'right']).optional(),
  key: z
    .string()
    .min(1)
    .max(30)
    .optional()
    .describe('Letter, digit, or named key such as Enter, Tab, Escape, ArrowDown'),
  modifiers: z
    .array(z.enum(['Control', 'Alt', 'Shift', 'Meta']))
    .max(4)
    .optional(),
  ref: z.string().max(100).optional().describe('Node reference from the latest snapshot'),
  snapshot_id: z.string().max(100).optional(),
  selector: z
    .string()
    .min(1)
    .max(1000)
    .optional()
    .describe('CSS selector observed in the page; use refs for interactive discovery'),
  value: z.string().max(10000).optional(),
  pixels: z.number().int().min(-10000).max(10000).optional(),
  milliseconds: z.number().int().min(0).max(10000).optional(),
});
export type BrowserCommand = z.infer<typeof BrowserCommandSchema>;
export const BrowserBoundsSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().min(0).max(20000),
    height: z.number().min(0).max(20000),
  })
  .nullable();
/**
 * Who controls a chat's browser page: nobody (the user browses freely), the agent (from its first
 * action until its turn ends), or the user after taking control during a turn.
 */
export type BrowserController = 'none' | 'agent' | 'user';
export const BrowserControlSchema = z.enum([
  'take-control',
  'cancel-run',
  'back',
  'forward',
  'reload',
  'stop',
  'pause',
  'resume',
  'close',
  'record',
  'stop-recording',
  'popout',
  'dock',
]);
export type BrowserBounds = { x: number; y: number; width: number; height: number };
export type BrowserControl =
  | 'take-control'
  | 'cancel-run'
  | 'back'
  | 'forward'
  | 'reload'
  | 'stop'
  | 'pause'
  | 'resume'
  | 'close'
  | 'record'
  | 'stop-recording'
  | 'popout'
  | 'dock';
export const BrowserTabActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('new'), url: z.string().max(10000).optional() }),
  z.object({ action: z.literal('select'), tabId: z.string().min(1).max(100) }),
  z.object({ action: z.literal('close'), tabId: z.string().min(1).max(100) }),
]);
export type BrowserTabAction = z.infer<typeof BrowserTabActionSchema>;
export interface DataHubBrowserState {
  protocolVersion?: number;
  activeTabId?: string;
  tabs?: Array<{ id: string; title: string; url: string }>;
  profileId?: string;
  profileName?: string;
  backendMode?: BrowserBackendMode;
  sitePermission?: SitePermissionPolicy;
  sessionName: string;
  open: boolean;
  device?: BrowserDeviceMode;
  emulatedWidth?: number;
  emulatedHeight?: number;
  poppedOut?: boolean;
  url: string;
  title: string;
  loading: boolean;
  /** Absent where control is not managed (scheduled-run monitors). */
  controller?: BrowserController;
  /** Who controls the agent's tab in the user's own Chrome (Connected Chrome). */
  chromeController?: BrowserController;
  paused: boolean;
  pauseReason?: 'manual' | 'hidden' | 'interrupted' | 'closed' | 'error' | 'handoff';
  handoff?: DataHubAccessGate & { startedAt: number };
  recording: boolean;
  builder?: DataHubBuilderState;
  canGoBack: boolean;
  canGoForward: boolean;
  error?: string;
  recordedTemplates: TabTemplate[];
  execution?: {
    status: 'running' | 'waiting' | 'completed' | 'failed' | 'cancelled' | 'timed_out';
    message: string;
    rowCount?: number;
    step?: number;
    page?: number;
    id?: string;
    startedAt?: number;
    deadlineAt?: number;
    recovery?: string;
  };
  preview: Array<Record<string, unknown>>;
}
export interface DataHubScreenshot {
  kind: 'screenshot';
  screenshot_id: string;
  mimeType: 'image/png';
  dataUrl: string;
  url: string;
  title: string;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
}
export interface DataHubBrowserBridge {
  command(sessionName: string, command: BrowserCommand, signal?: AbortSignal): Promise<unknown>;
  execute(
    sessionName: string,
    templates: TabTemplate[],
    signal?: AbortSignal
  ): Promise<Array<Record<string, unknown>>>;
}

export interface DataHubAccessGate {
  kind: 'login' | 'captcha';
  message: string;
}
