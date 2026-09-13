import type { TerminalEvent, TerminalSnapshot, TerminalTabInfo, TerminalTarget } from '../../types/terminal.js';
import { isValidCommandLine } from './commandLine.js';
import { TerminalOutputBuffer } from './outputBuffer.js';
import type { TerminalManagerDeps, TerminalProcess } from './ports.js';

export const TERMINAL_LIMITS = {
  /** Tabs one chat may have open. */
  tabsPerOwner: 4,
  /** Output kept per tab. */
  outputChars: 200_000,
  /** Characters of typed input accepted per write. */
  inputChars: 10_000,
  /** Terminal size bounds for an interactive shell. */
  minSize: 2,
  maxSize: 500,
} as const;

interface Tab {
  info: TerminalTabInfo;
  buffer: TerminalOutputBuffer;
  process: TerminalProcess | null;
  /** Command lines waiting for a shell that has just started and has not drawn its prompt yet. */
  queued?: { lines: string[]; timer: ReturnType<typeof setTimeout> };
}

/** Longest a command waits for a new shell's first output before it is typed anyway. */
const SHELL_READY_WAIT_MS = 1500;

/**
 * The user's terminal tabs, per chat. A tab runs one command at a time in the chat's folder with
 * an allowlisted environment. This is the user's terminal: commands start only from a user action
 * in the host, never from an agent tool (agents may read recent output through `read_terminal`).
 */
export class TerminalManager {
  private readonly tabs = new Map<string, Tab>();
  private readonly listeners = new Set<(event: TerminalEvent) => void>();

  constructor(private readonly deps: TerminalManagerDeps) {}

  subscribe(listener: (event: TerminalEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Tabs and recent output of one chat. */
  snapshot(owner: string): TerminalSnapshot {
    const tabs = this.ownerTabs(owner);
    return {
      tabs: tabs.map(tab => ({ ...tab.info })),
      output: Object.fromEntries(tabs.map(tab => [tab.info.id, tab.buffer.raw()])),
    };
  }

  /**
   * Run `command` in a tab of `owner`: `tabId` when given, otherwise an idle tab of the same
   * target, otherwise a new one. Throws when the command is not a valid single line, the target
   * is unavailable, or every tab is busy at the cap.
   */
  run(owner: string, cwd: string, command: string, options: { tabId?: string; target?: TerminalTarget } = {}): TerminalTabInfo {
    if (!isValidCommandLine(command)) throw new Error('This is not a single command line.');
    const target = options.tabId ? this.requireTab(owner, options.tabId).info.target : options.target ?? 'host';
    if (target === 'host' && this.deps.shells) return this.runInShell(owner, cwd, command, options.tabId);
    const tab = options.tabId
      ? this.requireTab(owner, options.tabId)
      : this.idleTab(owner, options.target ?? 'host') ?? this.createTab(owner, cwd, options.target ?? 'host');
    if (tab.process) throw new Error('A command is still running in this tab. Stop it or use another tab.');
    const factory = tab.info.target === 'vm' ? this.deps.vmProcesses : this.deps.processes;
    if (!factory) throw new Error('The VM is not available on this computer.');

    tab.info = { ...tab.info, cwd, running: true, exitCode: null, lastCommand: command };
    this.append(tab, `$ ${command}\n`);
    let child: TerminalProcess;
    try {
      child = factory.spawn({ command, cwd, env: this.deps.environment() });
    } catch (error) {
      this.append(tab, `Could not start the command: ${error instanceof Error ? error.message : String(error)}\n`);
      tab.info = { ...tab.info, running: false };
      this.emitTab(tab);
      return { ...tab.info };
    }
    tab.process = child;
    child.onData(data => {
      if (tab.process === child) this.append(tab, data);
    });
    child.onExit(code => {
      if (tab.process !== child) return;
      tab.process = null;
      tab.info = { ...tab.info, running: false, exitCode: code };
      this.append(tab, code === 0 ? '' : `\n[${code === null ? 'stopped' : `exit ${code}`}]\n`);
      this.emitTab(tab);
    });
    this.emitTab(tab);
    return { ...tab.info };
  }

  /** Open a new interactive shell tab in `cwd` (the "+" button). */
  openShell(owner: string, cwd: string, size?: { cols?: number; rows?: number }): TerminalTabInfo {
    if (!this.deps.shells) throw new Error('An interactive terminal is not available here.');
    const tab = this.createTab(owner, cwd, 'host', true);
    this.startShell(tab, cwd, size);
    return { ...tab.info };
  }

  /** Tell a tab's shell how large its terminal is. Ignored for tabs without a live shell. */
  resize(owner: string, tabId: string, cols: number, rows: number): void {
    const tab = this.requireTab(owner, tabId);
    const valid = (value: number) => Number.isInteger(value) && value >= TERMINAL_LIMITS.minSize && value <= TERMINAL_LIMITS.maxSize;
    if (!valid(cols) || !valid(rows)) throw new Error('Invalid terminal size.');
    tab.process?.resize?.(cols, rows);
  }

  /** Type a command line into the chat's shell: the given tab, else its first live shell, else a new one. */
  private runInShell(owner: string, cwd: string, command: string, tabId?: string): TerminalTabInfo {
    const tab = tabId
      ? this.requireTab(owner, tabId)
      : this.ownerTabs(owner).find(candidate => candidate.info.interactive && candidate.process) ??
        this.ownerTabs(owner).find(candidate => candidate.info.interactive) ??
        this.createTab(owner, cwd, 'host', true);
    // A shell that exited (the user typed `exit`) is started again in the chat's folder.
    if (!tab.process) this.startShell(tab, cwd);
    if (!tab.process) return { ...tab.info };
    tab.info = { ...tab.info, lastCommand: command };
    // Carriage return is what the Enter key sends to a terminal.
    if (tab.queued) tab.queued.lines.push(`${command}\r`);
    else tab.process.write(`${command}\r`);
    this.emitTab(tab);
    return { ...tab.info };
  }

  /** Type what was waiting for the shell's prompt. */
  private flushQueued(tab: Tab): void {
    const queued = tab.queued;
    if (!queued) return;
    clearTimeout(queued.timer);
    tab.queued = undefined;
    for (const line of queued.lines) tab.process?.write(line);
  }

  private startShell(tab: Tab, cwd: string, size?: { cols?: number; rows?: number }): void {
    let child: TerminalProcess;
    try {
      child = this.deps.shells!.spawn({ cwd, env: this.deps.environment(), cols: size?.cols, rows: size?.rows });
    } catch (error) {
      this.append(tab, `Could not start a shell: ${error instanceof Error ? error.message : String(error)}\r\n`);
      tab.info = { ...tab.info, cwd, running: false };
      this.emitTab(tab);
      return;
    }
    tab.process = child;
    tab.info = { ...tab.info, cwd, running: true, exitCode: null };
    // A command typed before the shell has drawn its prompt would be shown twice, so Run waits
    // for the shell's first output (or a short while, for a shell that prints nothing).
    const timer = setTimeout(() => this.flushQueued(tab), SHELL_READY_WAIT_MS);
    (timer as { unref?: () => void }).unref?.();
    tab.queued = { lines: [], timer };
    child.onData(data => {
      if (tab.process !== child) return;
      this.append(tab, data);
      this.flushQueued(tab);
    });
    child.onExit(code => {
      if (tab.process !== child) return;
      if (tab.queued) { clearTimeout(tab.queued.timer); tab.queued = undefined; }
      tab.process = null;
      tab.info = { ...tab.info, running: false, exitCode: code };
      this.append(tab, '\r\n[shell ended]\r\n');
      this.emitTab(tab);
    });
    this.emitTab(tab);
  }

  /** Send typed input to the running command of a tab. */
  write(owner: string, tabId: string, data: string): void {
    const tab = this.requireTab(owner, tabId);
    if (typeof data !== 'string' || data.length > TERMINAL_LIMITS.inputChars) throw new Error('Input is too long.');
    if (!tab.process) throw new Error('No command is running in this tab.');
    tab.process.write(data);
  }

  /**
   * Stop the running command of a tab; the tab and its output stay. In an interactive shell this
   * is Ctrl+C, which stops the command and keeps the shell.
   */
  stop(owner: string, tabId: string): void {
    const tab = this.requireTab(owner, tabId);
    if (tab.info.interactive) tab.process?.write('\u0003');
    else tab.process?.kill();
  }

  closeTab(owner: string, tabId: string): void {
    this.dispose(this.requireTab(owner, tabId));
  }

  /** Recent plain-text output for the agent's `read_terminal`. */
  read(owner: string, lines: number, tabId?: string): { tab: TerminalTabInfo; text: string; truncated: boolean } | null {
    const tab = tabId ? this.tabs.get(tabId) : this.ownerTabs(owner).at(-1);
    if (!tab || tab.info.owner !== owner) return null;
    return { tab: { ...tab.info }, text: tab.buffer.tail(lines), truncated: tab.buffer.truncated };
  }

  /** Kill and remove every tab of a chat (chat closed or deleted). */
  closeOwner(owner: string): void {
    for (const tab of this.ownerTabs(owner)) this.dispose(tab);
  }

  /** Kill everything now (app quit). */
  shutdown(): void {
    for (const tab of [...this.tabs.values()]) this.dispose(tab);
  }

  private ownerTabs(owner: string): Tab[] {
    return [...this.tabs.values()].filter(tab => tab.info.owner === owner);
  }

  private idleTab(owner: string, target: TerminalTarget): Tab | undefined {
    return this.ownerTabs(owner).find(tab => !tab.process && tab.info.target === target && !tab.info.interactive);
  }

  private requireTab(owner: string, tabId: string): Tab {
    const tab = this.tabs.get(tabId);
    // A tab of another chat is reported exactly like a missing one.
    if (!tab || tab.info.owner !== owner) throw new Error('This terminal tab is no longer open.');
    return tab;
  }

  private createTab(owner: string, cwd: string, target: TerminalTarget, interactive = false): Tab {
    const count = this.ownerTabs(owner).length;
    if (count >= TERMINAL_LIMITS.tabsPerOwner) {
      throw new Error(interactive
        ? `This chat already has ${TERMINAL_LIMITS.tabsPerOwner} terminal tabs. Close one first.`
        : `Every terminal tab of this chat is busy (limit ${TERMINAL_LIMITS.tabsPerOwner}). Stop a command first.`);
    }
    const tab: Tab = {
      info: { id: this.deps.newId(), owner, title: `${target === 'vm' ? 'VM' : 'Terminal'} ${count + 1}`, target, interactive, cwd, running: false, exitCode: null },
      buffer: new TerminalOutputBuffer(TERMINAL_LIMITS.outputChars),
      process: null,
    };
    this.tabs.set(tab.info.id, tab);
    return tab;
  }

  private dispose(tab: Tab): void {
    const child = tab.process;
    if (tab.queued) { clearTimeout(tab.queued.timer); tab.queued = undefined; }
    // Detach first so the exit callback does not touch a removed tab.
    tab.process = null;
    child?.kill();
    this.tabs.delete(tab.info.id);
    this.emit({ kind: 'closed', tabId: tab.info.id, owner: tab.info.owner });
  }

  private append(tab: Tab, data: string): void {
    if (!data) return;
    tab.buffer.append(data);
    this.emit({ kind: 'output', tabId: tab.info.id, owner: tab.info.owner, data });
  }

  private emitTab(tab: Tab): void {
    this.emit({ kind: 'tab', tab: { ...tab.info } });
  }

  private emit(event: TerminalEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // A failing listener (a closed window) must not break the terminal.
      }
    }
  }
}
