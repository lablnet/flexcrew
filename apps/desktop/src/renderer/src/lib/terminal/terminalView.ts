/** Pure view model of the terminal drawer: tabs and output of the chat that is open. */
import { normalizeTerminalText } from '@flexcrew/core/services/terminal/outputBuffer.js';
import type { TerminalEvent, TerminalSnapshot, TerminalTabInfo } from '@flexcrew/core/types/terminal.js';

/** Output kept per tab in the renderer; the host keeps its own bounded copy. */
export const MAX_VIEW_CHARS = 200_000;

export interface TerminalViewState {
  /** Chat whose terminal is shown. Events of other chats are ignored. */
  owner: string | null;
  tabs: TerminalTabInfo[];
  output: Record<string, string>;
  activeId: string | null;
}

export const EMPTY_TERMINAL_VIEW: TerminalViewState = { owner: null, tabs: [], output: {}, activeId: null };

const bounded = (text: string) => (text.length > MAX_VIEW_CHARS ? text.slice(-MAX_VIEW_CHARS) : text);

/** State for `owner` from a host snapshot; the previously active tab stays active when it still exists. */
export function terminalViewFromSnapshot(owner: string, snapshot: TerminalSnapshot, previousActive: string | null = null): TerminalViewState {
  const tabs = snapshot.tabs.filter(tab => tab.owner === owner);
  const ids = new Set(tabs.map(tab => tab.id));
  return {
    owner,
    tabs,
    output: Object.fromEntries(tabs.map(tab => [tab.id, bounded(snapshot.output[tab.id] ?? '')])),
    activeId: previousActive && ids.has(previousActive) ? previousActive : tabs.at(-1)?.id ?? null,
  };
}

export function applyTerminalEvent(state: TerminalViewState, event: TerminalEvent): TerminalViewState {
  const owner = event.kind === 'tab' ? event.tab.owner : event.owner;
  if (!state.owner || owner !== state.owner) return state;

  if (event.kind === 'tab') {
    const known = state.tabs.some(tab => tab.id === event.tab.id);
    return {
      ...state,
      tabs: known ? state.tabs.map(tab => (tab.id === event.tab.id ? event.tab : tab)) : [...state.tabs, event.tab],
      // A tab that just started a command comes to the front.
      activeId: event.tab.running || !state.activeId ? event.tab.id : state.activeId,
    };
  }
  if (event.kind === 'output') {
    return { ...state, output: { ...state.output, [event.tabId]: bounded((state.output[event.tabId] ?? '') + event.data) } };
  }
  const tabs = state.tabs.filter(tab => tab.id !== event.tabId);
  const { [event.tabId]: _removed, ...output } = state.output;
  return { ...state, tabs, output, activeId: state.activeId === event.tabId ? tabs.at(-1)?.id ?? null : state.activeId };
}

/** Plain text for the output area (escape sequences removed, rewritten lines collapsed). */
export function terminalDisplayText(raw: string | undefined): string {
  return normalizeTerminalText(raw ?? '');
}

/** One-line status shown beside a tab title. */
export function terminalTabStatus(tab: TerminalTabInfo): string {
  // A live shell needs no label; it only says so when it has ended.
  if (tab.interactive) return tab.running ? '' : 'Shell ended';
  if (tab.running) return 'Running';
  if (!tab.lastCommand) return 'Ready';
  if (tab.exitCode === null) return 'Stopped';
  return tab.exitCode === 0 ? 'Done' : `Failed (exit ${tab.exitCode})`;
}

/** Modes whose chats can run commands: Code on this computer, Cowork in its VM (mirrors the host rule). */
export function modeRunsCommands(mode: string | undefined): boolean {
  return mode === 'build' || mode === 'cowork';
}

/** Whether another shell tab may be opened (a Code chat under the per-chat tab limit). */
export function canOpenShellTab(tabs: readonly TerminalTabInfo[], canOpenShell: boolean, limit = 4): boolean {
  return canOpenShell && tabs.length < limit;
}
