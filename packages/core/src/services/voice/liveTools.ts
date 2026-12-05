/**
 * The functions live voice models may call, described once and turned into each provider's
 * schema, and the one reader of what a model sends back. Pure and free of Node imports: the
 * host adapters build schemas from it and the renderer's call engines route calls with it.
 */

import { FLEX_PILOT_STOP_TOOL, FLEX_PILOT_TOOL, RUN_FLEXCREW_TASK_TOOL } from '../../prompts/tools/voice/index.js';

export interface LiveToolParam {
  type: 'string' | 'boolean';
  description: string;
  enum?: readonly string[];
}

export interface LiveToolSpec {
  name: string;
  description: string;
  params: Readonly<Record<string, LiveToolParam>>;
  required: readonly string[];
}

/** Modes a call may ask Flex Pilot for. Drive is never one: its consent is a click in the app. */
export const CALL_PILOT_MODES = ['background', 'guide', 'dry-run'] as const;
export type CallPilotMode = (typeof CALL_PILOT_MODES)[number];

/** Longest task or app name a call may send; the host checks again. */
const MAX_TASK_CHARS = 4000;
const MAX_APP_CHARS = 200;

export const LIVE_TOOLS: readonly LiveToolSpec[] = [
  {
    name: RUN_FLEXCREW_TASK_TOOL.name,
    description: RUN_FLEXCREW_TASK_TOOL.description,
    params: {
      task: { type: 'string', description: RUN_FLEXCREW_TASK_TOOL.taskDescription },
      new_session: { type: 'boolean', description: RUN_FLEXCREW_TASK_TOOL.newSessionDescription },
    },
    required: ['task'],
  },
  {
    name: FLEX_PILOT_TOOL.name,
    description: FLEX_PILOT_TOOL.description,
    params: {
      task: { type: 'string', description: FLEX_PILOT_TOOL.taskDescription },
      app: { type: 'string', description: FLEX_PILOT_TOOL.appDescription },
      mode: { type: 'string', description: FLEX_PILOT_TOOL.modeDescription, enum: CALL_PILOT_MODES },
    },
    required: ['task'],
  },
  { name: FLEX_PILOT_STOP_TOOL.name, description: FLEX_PILOT_STOP_TOOL.description, params: {}, required: [] },
];

/** A tool as an OpenAI Realtime session `tools` entry (JSON Schema). */
export function jsonSchemaTool(spec: LiveToolSpec) {
  return {
    type: 'function' as const,
    name: spec.name,
    description: spec.description,
    parameters: {
      type: 'object' as const,
      properties: Object.fromEntries(Object.entries(spec.params).map(([key, p]) => [key, { type: p.type, description: p.description, ...(p.enum ? { enum: [...p.enum] } : {}) }])),
      required: [...spec.required],
    },
  };
}

/** A tool as a Gemini Live `functionDeclarations` entry (upper-case OpenAPI subset). */
export function geminiDeclaration(spec: LiveToolSpec) {
  return {
    name: spec.name,
    description: spec.description,
    parameters: {
      type: 'OBJECT' as const,
      properties: Object.fromEntries(Object.entries(spec.params).map(([key, p]) => [key, { type: p.type.toUpperCase(), description: p.description, ...(p.enum ? { enum: [...p.enum] } : {}) }])),
      required: [...spec.required],
    },
  };
}

/** What a live model asked for, checked. */
export type LiveToolCall =
  | { tool: 'workspace'; task: string; newSession: boolean }
  | { tool: 'pilot'; task: string; mode: CallPilotMode; app: string | null }
  | { tool: 'pilot-stop' }
  | { tool: 'invalid'; error: string };

function argsOf(raw: unknown): Record<string, unknown> | null {
  if (typeof raw === 'string') {
    try {
      raw = raw.trim() ? JSON.parse(raw) : {};
    } catch {
      return null;
    }
  }
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
}

/**
 * Read a live model's function call. Arguments may be a JSON string (OpenAI) or an object (Gemini).
 * Only the documented fields are read, each checked; a model can never ask for Drive or consent.
 */
export function parseLiveToolCall(name: string, rawArgs: unknown): LiveToolCall {
  const args = argsOf(rawArgs);
  if (!args) return { tool: 'invalid', error: 'the arguments are not a JSON object' };
  const task = typeof args.task === 'string' ? args.task.trim() : '';
  switch (name) {
    case RUN_FLEXCREW_TASK_TOOL.name:
      if (!task) return { tool: 'invalid', error: 'empty task' };
      return { tool: 'workspace', task, newSession: args.new_session === true };
    case FLEX_PILOT_TOOL.name: {
      if (!task) return { tool: 'invalid', error: 'empty task' };
      if (task.length > MAX_TASK_CHARS) return { tool: 'invalid', error: `the task is longer than ${MAX_TASK_CHARS} characters` };
      const mode = args.mode === undefined || args.mode === null || args.mode === '' ? 'background' : args.mode;
      if (!(CALL_PILOT_MODES as readonly unknown[]).includes(mode)) return { tool: 'invalid', error: `mode must be one of ${CALL_PILOT_MODES.join(', ')}` };
      const app = typeof args.app === 'string' && args.app.trim() ? args.app.trim() : null;
      if (app && app.length > MAX_APP_CHARS) return { tool: 'invalid', error: 'the app name is too long' };
      return { tool: 'pilot', task, mode: mode as CallPilotMode, app };
    }
    case FLEX_PILOT_STOP_TOOL.name:
      return { tool: 'pilot-stop' };
    default:
      return { tool: 'invalid', error: `unsupported tool "${name}"` };
  }
}
