import { describe, expect, it } from 'vitest';
import { TERMINAL_LIMITS } from '../../../src/services/terminal/TerminalManager.js';
import type { TerminalEvent } from '../../../src/types/terminal.js';
import { fakeTerminal } from './fakes.js';

describe('TerminalManager', () => {
  it('runs a command in the chat folder with the allowlisted environment', () => {
    const { manager, processes } = fakeTerminal();
    const tab = manager.run('code-a', '/work/a', 'npm test');
    expect(tab).toMatchObject({ owner: 'code-a', cwd: '/work/a', running: true, lastCommand: 'npm test' });
    expect(processes[0]!.request).toEqual({ command: 'npm test', cwd: '/work/a', env: { PATH: '/usr/bin' } });
  });

  it('streams output and records the exit code', () => {
    const { manager, processes } = fakeTerminal();
    const events: TerminalEvent[] = [];
    manager.subscribe(event => events.push(event));
    const tab = manager.run('code-a', '/work/a', 'ls');
    processes[0]!.emit('file.txt\n');
    processes[0]!.finish(0);

    const snapshot = manager.snapshot('code-a');
    expect(snapshot.tabs[0]).toMatchObject({ id: tab.id, running: false, exitCode: 0 });
    expect(snapshot.output[tab.id]).toBe('$ ls\nfile.txt\n');
    expect(events.filter(e => e.kind === 'output').map(e => (e as { data: string }).data)).toEqual(['$ ls\n', 'file.txt\n']);
    expect(events.at(-1)).toMatchObject({ kind: 'tab', tab: { running: false, exitCode: 0 } });
  });

  it('marks a failed command in the output', () => {
    const { manager, processes } = fakeTerminal();
    const tab = manager.run('code-a', '/w', 'false');
    processes[0]!.finish(1);
    expect(manager.snapshot('code-a').output[tab.id]).toContain('[exit 1]');
  });

  it('reuses an idle tab and opens another while one is busy', () => {
    const { manager, processes } = fakeTerminal();
    const first = manager.run('code-a', '/w', 'sleep 100');
    const second = manager.run('code-a', '/w', 'ls');
    expect(second.id).not.toBe(first.id);
    processes[1]!.finish(0);
    expect(manager.run('code-a', '/w', 'pwd').id).toBe(second.id);
  });

  it('refuses a second command in a busy tab and more tabs than the cap', () => {
    const { manager } = fakeTerminal();
    const tab = manager.run('code-a', '/w', 'sleep 100');
    expect(() => manager.run('code-a', '/w', 'ls', { tabId: tab.id })).toThrow(/still running/);
    for (let i = 1; i < TERMINAL_LIMITS.tabsPerOwner; i++) manager.run('code-a', '/w', 'sleep 100');
    expect(() => manager.run('code-a', '/w', 'ls')).toThrow(/busy/);
    // Another chat is not affected by this chat's cap.
    expect(manager.run('code-b', '/w', 'ls').owner).toBe('code-b');
  });

  it('rejects anything that is not a single command line', () => {
    const { manager, processes } = fakeTerminal();
    expect(() => manager.run('code-a', '/w', 'ls\nrm -rf x')).toThrow();
    expect(() => manager.run('code-a', '/w', '   ')).toThrow();
    expect(() => manager.run('code-a', '/w', 'a'.repeat(5000))).toThrow();
    expect(processes).toHaveLength(0);
    expect(manager.snapshot('code-a').tabs).toHaveLength(0);
  });

  it('never lets one chat touch another chat\'s tab', () => {
    const { manager, processes } = fakeTerminal();
    const tab = manager.run('code-a', '/w', 'cat');
    expect(() => manager.write('code-b', tab.id, 'x')).toThrow(/no longer open/);
    expect(() => manager.stop('code-b', tab.id)).toThrow(/no longer open/);
    expect(() => manager.closeTab('code-b', tab.id)).toThrow(/no longer open/);
    expect(() => manager.run('code-b', '/w', 'ls', { tabId: tab.id })).toThrow(/no longer open/);
    expect(manager.read('code-b', 10, tab.id)).toBeNull();
    expect(manager.snapshot('code-b').tabs).toHaveLength(0);
    expect(processes[0]!.killed).toBe(0);
  });

  it('passes typed input to the running command only', () => {
    const { manager, processes } = fakeTerminal();
    const tab = manager.run('code-a', '/w', 'cat');
    manager.write('code-a', tab.id, 'hello\n');
    expect(processes[0]!.written).toEqual(['hello\n']);
    processes[0]!.finish(0);
    expect(() => manager.write('code-a', tab.id, 'late')).toThrow(/No command/);
    expect(() => manager.write('code-a', tab.id, 'x'.repeat(TERMINAL_LIMITS.inputChars + 1))).toThrow(/too long/);
  });

  it('Stop kills the command and keeps the tab', () => {
    const { manager, processes } = fakeTerminal();
    const tab = manager.run('code-a', '/w', 'sleep 100');
    manager.stop('code-a', tab.id);
    expect(processes[0]!.killed).toBe(1);
    const after = manager.snapshot('code-a');
    expect(after.tabs[0]).toMatchObject({ running: false, exitCode: null });
    expect(after.output[tab.id]).toContain('[stopped]');
  });

  it('closing a chat kills only its commands', () => {
    const { manager, processes } = fakeTerminal();
    manager.run('code-a', '/w', 'sleep 1');
    manager.run('code-a', '/w', 'sleep 2');
    manager.run('code-b', '/w', 'sleep 3');
    const events: TerminalEvent[] = [];
    manager.subscribe(event => events.push(event));
    manager.closeOwner('code-a');
    expect(processes.map(p => p.killed)).toEqual([1, 1, 0]);
    expect(manager.snapshot('code-a').tabs).toHaveLength(0);
    expect(manager.snapshot('code-b').tabs).toHaveLength(1);
    expect(events.filter(e => e.kind === 'closed')).toHaveLength(2);
    // A removed tab emits nothing more.
    expect(events.every(e => e.kind === 'closed')).toBe(true);
  });

  it('keeps VM and host commands in separate tabs', () => {
    const { manager, processes } = fakeTerminal({ vm: true });
    const host = manager.run('cowork-a', '/w', 'ls');
    processes[0]!.finish(0);
    const vm = manager.run('cowork-a', '/w', 'python3 x.py', { target: 'vm' });
    expect(vm.id).not.toBe(host.id);
    expect(vm).toMatchObject({ target: 'vm', title: 'VM 2' });
    processes[1]!.finish(0);
    expect(manager.run('cowork-a', '/w', 'ls').id).toBe(host.id);
    expect(manager.run('cowork-a', '/w', 'ls', { target: 'vm' }).id).toBe(vm.id);
  });

  it('refuses a VM command where there is no VM', () => {
    const { manager, processes } = fakeTerminal();
    expect(() => manager.run('cowork-a', '/w', 'ls', { target: 'vm' })).toThrow(/VM is not available/);
    expect(processes).toHaveLength(0);
  });

  it('shutdown kills everything', () => {
    const { manager, processes } = fakeTerminal();
    manager.run('code-a', '/w', 'sleep 1');
    manager.run('code-b', '/w', 'sleep 2');
    manager.shutdown();
    expect(processes.every(p => p.killed === 1)).toBe(true);
  });

  it('reports a command that cannot start without leaving the tab busy', () => {
    const { manager } = fakeTerminal({ failSpawn: true });
    const tab = manager.run('code-a', '/w', 'nope');
    expect(tab.running).toBe(false);
    expect(manager.snapshot('code-a').output[tab.id]).toContain('Could not start the command');
  });

  it('reads recent plain-text output for the agent', () => {
    const { manager, processes } = fakeTerminal();
    const tab = manager.run('code-a', '/w', 'build');
    processes[0]!.emit('\u001b[32mok\u001b[0m line 1\nline 2\nline 3\n');
    expect(manager.read('code-a', 2)).toMatchObject({ text: 'line 2\nline 3', truncated: false, tab: { id: tab.id } });
    expect(manager.read('code-a', 100)!.text).toBe('$ build\nok line 1\nline 2\nline 3');
    expect(manager.read('code-none', 10)).toBeNull();
  });

  it('a failing listener does not break the terminal', () => {
    const { manager, processes } = fakeTerminal();
    manager.subscribe(() => { throw new Error('window closed'); });
    const tab = manager.run('code-a', '/w', 'ls');
    processes[0]!.emit('x\n');
    processes[0]!.finish(0);
    expect(manager.snapshot('code-a').output[tab.id]).toContain('x');
  });
});
