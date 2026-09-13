import { describe, expect, it } from 'vitest';
import type { TerminalTabInfo } from '@flexcrew/core/types/terminal.js';
import { applyTerminalEvent, canOpenShellTab, EMPTY_TERMINAL_VIEW, MAX_VIEW_CHARS, terminalDisplayText, terminalTabStatus, terminalViewFromSnapshot } from './terminalView.js';

const tab = (id: string, over: Partial<TerminalTabInfo> = {}): TerminalTabInfo =>
  ({ id, owner: 'code-a', title: id, target: 'host', interactive: false, cwd: '/w', running: false, exitCode: null, ...over });

describe('terminal view', () => {
  it('starts from a snapshot of the open chat only', () => {
    const view = terminalViewFromSnapshot('code-a', { tabs: [tab('t1'), tab('x', { owner: 'code-b' })], output: { t1: 'hi', x: 'other' } });
    expect(view.tabs.map(t => t.id)).toEqual(['t1']);
    expect(view.output).toEqual({ t1: 'hi' });
    expect(view.activeId).toBe('t1');
  });

  it('keeps the active tab across a refresh when it still exists', () => {
    const snapshot = { tabs: [tab('t1'), tab('t2')], output: {} };
    expect(terminalViewFromSnapshot('code-a', snapshot, 't1').activeId).toBe('t1');
    expect(terminalViewFromSnapshot('code-a', snapshot, 'gone').activeId).toBe('t2');
    expect(terminalViewFromSnapshot('code-a', { tabs: [], output: {} }).activeId).toBeNull();
  });

  it('adds tabs, appends output and brings a running tab forward', () => {
    let view = terminalViewFromSnapshot('code-a', { tabs: [tab('t1')], output: { t1: '' } });
    view = applyTerminalEvent(view, { kind: 'tab', tab: tab('t2', { running: true }) });
    view = applyTerminalEvent(view, { kind: 'output', tabId: 't2', owner: 'code-a', data: 'a' });
    view = applyTerminalEvent(view, { kind: 'output', tabId: 't2', owner: 'code-a', data: 'b' });
    expect(view.tabs.map(t => t.id)).toEqual(['t1', 't2']);
    expect(view.activeId).toBe('t2');
    expect(view.output.t2).toBe('ab');
    view = applyTerminalEvent(view, { kind: 'tab', tab: tab('t1', { exitCode: 0 }) });
    expect(view.activeId).toBe('t2');
  });

  it('ignores events of other chats and events before a chat is known', () => {
    const view = terminalViewFromSnapshot('code-a', { tabs: [tab('t1')], output: { t1: 'x' } });
    expect(applyTerminalEvent(view, { kind: 'output', tabId: 't9', owner: 'code-b', data: 'secret' })).toBe(view);
    expect(applyTerminalEvent(view, { kind: 'tab', tab: tab('t9', { owner: 'code-b' }) })).toBe(view);
    expect(applyTerminalEvent(EMPTY_TERMINAL_VIEW, { kind: 'tab', tab: tab('t1') })).toBe(EMPTY_TERMINAL_VIEW);
  });

  it('removes a closed tab and picks another', () => {
    let view = terminalViewFromSnapshot('code-a', { tabs: [tab('t1'), tab('t2')], output: { t1: 'a', t2: 'b' } }, 't2');
    view = applyTerminalEvent(view, { kind: 'closed', tabId: 't2', owner: 'code-a' });
    expect(view.tabs.map(t => t.id)).toEqual(['t1']);
    expect(view.output).toEqual({ t1: 'a' });
    expect(view.activeId).toBe('t1');
    view = applyTerminalEvent(view, { kind: 'closed', tabId: 't1', owner: 'code-a' });
    expect(view.activeId).toBeNull();
  });

  it('bounds the output it keeps', () => {
    let view = terminalViewFromSnapshot('code-a', { tabs: [tab('t1')], output: { t1: 'a'.repeat(MAX_VIEW_CHARS) } });
    view = applyTerminalEvent(view, { kind: 'output', tabId: 't1', owner: 'code-a', data: 'END' });
    expect(view.output.t1).toHaveLength(MAX_VIEW_CHARS);
    expect(view.output.t1!.endsWith('END')).toBe(true);
  });

  it('shows plain text and a status per tab', () => {
    expect(terminalDisplayText('\u001b[31mred\u001b[0m\r\n')).toBe('red\n');
    expect(terminalDisplayText(undefined)).toBe('');
    expect(terminalTabStatus(tab('t'))).toBe('Ready');
    expect(terminalTabStatus(tab('t', { running: true, lastCommand: 'x' }))).toBe('Running');
    expect(terminalTabStatus(tab('t', { lastCommand: 'x', exitCode: 0 }))).toBe('Done');
    expect(terminalTabStatus(tab('t', { lastCommand: 'x', exitCode: 2 }))).toBe('Failed (exit 2)');
    expect(terminalTabStatus(tab('t', { lastCommand: 'x' }))).toBe('Stopped');
    expect(terminalTabStatus(tab('t', { interactive: true, running: true }))).toBe('');
    expect(terminalTabStatus(tab('t', { interactive: true, running: false, exitCode: 0 }))).toBe('Shell ended');
    expect(canOpenShellTab([tab('a'), tab('b')], true)).toBe(true);
    expect(canOpenShellTab([tab('a'), tab('b'), tab('c'), tab('d')], true)).toBe(false);
    expect(canOpenShellTab([], false)).toBe(false);
  });
});
