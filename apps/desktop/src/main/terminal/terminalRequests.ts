/**
 * Rules for terminal requests from the renderer. The renderer never chooses the chat, the folder
 * or where a command runs: the host derives all three from the chat that is open.
 */
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { TerminalTarget } from '@flexcrew/core/types/terminal.js';
import { isValidCommandLine } from '@flexcrew/core/services/terminal/commandLine.js';
import { TERMINAL_LIMITS } from '@flexcrew/core/services/terminal/TerminalManager.js';

export interface TerminalChat {
  sessionName: string;
  mode: AgentMode;
  /** The chat's workspace folder, when it has one. */
  folder: string | null;
}

export interface TerminalPlan {
  owner: string;
  cwd: string;
  target: TerminalTarget;
}

/** Where commands of a mode run, or null for modes whose chats offer Copy only. */
export function terminalTargetForMode(mode: AgentMode | undefined): TerminalTarget | null {
  if (mode === 'build') return 'host';
  // Cowork runs commands in its VM, like the Cowork agent itself.
  if (mode === 'cowork') return 'vm';
  return null;
}

/** Decide where a command from the open chat runs. Throws a message the user can read. */
export function planTerminalRun(chat: TerminalChat | null): TerminalPlan {
  if (!chat) throw new Error('Open a chat first.');
  const target = terminalTargetForMode(chat.mode);
  if (!target) throw new Error('Commands can be run from Code and Cowork chats.');
  if (!chat.folder) throw new Error('Choose a folder for this chat first, then run the command.');
  return { owner: chat.sessionName, cwd: chat.folder, target };
}

export function requireCommand(value: unknown): string {
  if (!isValidCommandLine(value)) throw new Error('Only a single command line can be run.');
  return value.trim();
}

export function requireTabId(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 100) throw new Error('Invalid terminal tab.');
  return value;
}

export function optionalTabId(value: unknown): string | undefined {
  return value === undefined || value === null ? undefined : requireTabId(value);
}

export function requireInput(value: unknown): string {
  if (typeof value !== 'string' || value.length > TERMINAL_LIMITS.inputChars) throw new Error('Invalid terminal input.');
  return value;
}

/** A terminal dimension from the renderer: a whole number within the manager's bounds. */
export function requireSize(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < TERMINAL_LIMITS.minSize || value > TERMINAL_LIMITS.maxSize) {
    throw new Error('Invalid terminal size.');
  }
  return value;
}

export function optionalSize(value: unknown): number | undefined {
  return value === undefined || value === null ? undefined : requireSize(value);
}
