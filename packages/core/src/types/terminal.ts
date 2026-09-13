/** Where a tab runs its commands: on this computer, or inside the Cowork VM. */
export type TerminalTarget = 'host' | 'vm';

/** A terminal tab of one chat: the user's own shell, shown in the terminal drawer/pane. */
export interface TerminalTabInfo {
  id: string;
  /** Chat that owns the tab; the tab dies with it. */
  owner: string;
  title: string;
  target: TerminalTarget;
  /** A live shell the user types into (pty). Otherwise the tab runs one command at a time. */
  interactive: boolean;
  cwd: string;
  /** Whether a command is running in the tab right now (for an interactive tab: its shell is alive). */
  running: boolean;
  /** Exit code of the last command (null while running, or when it was killed by a signal). */
  exitCode: number | null;
  /** The command that is running or ran last. */
  lastCommand?: string;
}

export type TerminalEvent =
  | { kind: 'tab'; tab: TerminalTabInfo }
  | { kind: 'output'; tabId: string; owner: string; data: string }
  | { kind: 'closed'; tabId: string; owner: string };

export interface TerminalSnapshot {
  tabs: TerminalTabInfo[];
  /** Recent output per tab id, so a renderer that just mounted can show what it missed. */
  output: Record<string, string>;
}
