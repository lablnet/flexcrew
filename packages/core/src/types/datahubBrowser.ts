import { z } from 'zod';
import type { DataHubBuilderState } from './datahubBuilder.js';
import type { TabTemplate } from './datahub.js';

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
  ]),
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
export const BrowserControlSchema = z.enum([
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
]);
export type BrowserBounds = { x: number; y: number; width: number; height: number };
export type BrowserControl =
  | 'cancel-run'
  | 'back'
  | 'forward'
  | 'reload'
  | 'stop'
  | 'pause'
  | 'resume'
  | 'close'
  | 'record'
  | 'stop-recording';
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
  sessionName: string;
  open: boolean;
  url: string;
  title: string;
  loading: boolean;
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
