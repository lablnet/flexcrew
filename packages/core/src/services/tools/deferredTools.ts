/**
 * Tools loaded on demand. A chat with many connector and plugin tools (or a model with a small
 * context window) would spend too much of its budget on tool schemas. Past a size threshold only
 * the essential tools are sent in full; the deferred ones are listed by name with one line each,
 * and the model brings in the schemas it needs with `load_tools`.
 *
 * This module holds the rules (what is deferred, the catalog text, which tools an agent has
 * loaded). It changes only what the model is *shown*: every tool stays executable through the same
 * wrapped call, so connector access checks and approvals are untouched.
 */

/** The part of a tool these rules read. */
export interface ToolSummary {
  name: string;
  description?: string;
}

export const DEFERRED_TOOL_LIMITS = {
  /** Discovered tools at or above this count are deferred. */
  minTools: 12,
  /** Discovered tools whose definitions cost at least this many tokens are deferred, however few. */
  minTokens: 6_000,
  /** Characters of a tool's description kept in the catalog. */
  catalogLineChars: 140,
  /** Tools one `load_tools` call may name. */
  namesPerCall: 20,
} as const;

/**
 * A model with a small context window cannot afford every built-in schema either (a 32k window
 * spent 71% on tool definitions). When the tools would take at least this share of the window,
 * everything except `ESSENTIAL_TOOL_NAMES` is deferred, built-in tools included.
 */
export const SMALL_WINDOW_TOOL_SHARE = 0.25;

/** Tools always shown in full: reading, searching, editing, running commands and asking the user. */
export const ESSENTIAL_TOOL_NAMES: ReadonlySet<string> = new Set([
  'read_file', 'list_files', 'project_tree', 'glob_find', 'text_search', 'symbol_search', 'code_index',
  'edit_file', 'write_file', 'apply_search_replace', 'run_shell', 'git_status', 'git_diff',
  'update_todos', 'ask_multiple_choice', 'web_search', 'read_url', 'use_skill', 'search_skills', 'read_skill_resource',
]);

/** Whether the whole tool set is too large for the model's context window to carry in full. */
export function shouldDeferBuiltins(input: { enabled: boolean; contextWindow: number; tokens: number }): boolean {
  return input.enabled && input.contextWindow > 0 && input.tokens >= input.contextWindow * SMALL_WINDOW_TOOL_SHARE;
}

/** The tool that loads deferred tools. Present only while tools are deferred. */
export const LOAD_TOOLS_TOOL_NAME = 'load_tools';

/**
 * Whether an agent's discovered tools are deferred.
 *
 * @param input How many discovered tools there are, what their definitions cost, and the setting
 */
export function shouldDeferTools(input: { enabled: boolean; discovered: number; tokens: number }): boolean {
  if (!input.enabled || input.discovered === 0) return false;
  return input.discovered >= DEFERRED_TOOL_LIMITS.minTools || input.tokens >= DEFERRED_TOOL_LIMITS.minTokens;
}

/** The first sentence of a description, cut to one catalog line. */
function oneLine(description: string | undefined): string {
  const text = (description ?? '').replace(/\s+/g, ' ').trim();
  const sentence = /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
  return sentence.length > DEFERRED_TOOL_LIMITS.catalogLineChars ? `${sentence.slice(0, DEFERRED_TOOL_LIMITS.catalogLineChars - 1)}…` : sentence;
}

/**
 * The section of the system prompt that lists the deferred tools.
 *
 * @param deferred The tools the model is not shown in full
 */
export function deferredToolCatalog(deferred: readonly ToolSummary[]): string {
  if (deferred.length === 0) return '';
  const lines = [...deferred].sort((a, b) => a.name.localeCompare(b.name)).map((tool) => `- ${tool.name}${oneLine(tool.description) ? `: ${oneLine(tool.description)}` : ''}`);
  return [
    '## Tools you can load',
    `These tools are available but not loaded. To use one, call ${LOAD_TOOLS_TOOL_NAME} with its exact name first; it can then be called from your next step and stays loaded for this chat. Load only what the task needs.`,
    ...lines,
  ].join('\n');
}

/** What an agent has deferred and what it has loaded. */
interface DeferredState {
  deferred: Map<string, ToolSummary>;
  loaded: Set<string>;
}

/** Keyed by the agent object, so the state lives exactly as long as the chat's agent does. */
const states = new WeakMap<object, DeferredState>();

/**
 * Record which of an agent's tools are deferred (called when its graph is built). Tools it loaded
 * earlier stay loaded while they still exist.
 *
 * @param agent The agent
 * @param deferred Its deferred tools; empty when nothing is deferred
 */
export function setDeferredTools(agent: object, deferred: readonly ToolSummary[]): void {
  const names = new Map(deferred.map((tool) => [tool.name, tool]));
  const loaded = new Set([...(states.get(agent)?.loaded ?? [])].filter((name) => names.has(name)));
  states.set(agent, { deferred: names, loaded });
}

/** Names of the deferred tools an agent has loaded, sorted (a stable key for the model binding). */
export function loadedDeferredTools(agent: object): string[] {
  return [...(states.get(agent)?.loaded ?? [])].sort();
}

export interface LoadToolsResult {
  loaded: string[];
  alreadyLoaded: string[];
  unknown: string[];
  /** Deferred tools whose names come closest to the unknown ones, to correct a near miss. */
  suggestions: string[];
}

/**
 * Load deferred tools for an agent. Only the agent's own deferred tools can be loaded: a built-in
 * tool, another agent's tool and a made-up name are all `unknown`.
 *
 * @param agent The agent
 * @param names The tools asked for
 */
export function loadDeferredTools(agent: object, names: readonly string[]): LoadToolsResult {
  const state = states.get(agent);
  const result: LoadToolsResult = { loaded: [], alreadyLoaded: [], unknown: [], suggestions: [] };
  for (const raw of [...new Set(names.map((name) => name.trim()).filter(Boolean))].slice(0, DEFERRED_TOOL_LIMITS.namesPerCall)) {
    if (!state?.deferred.has(raw)) result.unknown.push(raw);
    else if (state.loaded.has(raw)) result.alreadyLoaded.push(raw);
    else {
      state.loaded.add(raw);
      result.loaded.push(raw);
    }
  }
  if (state && result.unknown.length > 0) {
    const wanted = result.unknown.map((name) => name.toLowerCase());
    result.suggestions = [...state.deferred.keys()].filter((name) => wanted.some((want) => name.toLowerCase().includes(want) || want.includes(name.toLowerCase()))).slice(0, 5);
  }
  return result;
}

/** What `load_tools` tells the model. */
export function describeLoadResult(result: LoadToolsResult): string {
  const parts: string[] = [];
  if (result.loaded.length) parts.push(`[OK] Loaded: ${result.loaded.join(', ')}. Call them from your next step.`);
  if (result.alreadyLoaded.length) parts.push(`Already loaded: ${result.alreadyLoaded.join(', ')}.`);
  if (result.unknown.length) {
    parts.push(`[ERROR] Not a tool you can load: ${result.unknown.join(', ')}. Use the exact names from "Tools you can load".${result.suggestions.length ? ` Did you mean: ${result.suggestions.join(', ')}?` : ''}`);
  }
  return parts.join('\n') || '[ERROR] Name at least one tool to load.';
}
