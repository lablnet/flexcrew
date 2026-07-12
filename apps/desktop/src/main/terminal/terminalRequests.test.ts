import { describe, expect, it } from 'vitest';
import { optionalSize, optionalTabId, planTerminalRun, requireCommand, requireInput, requireSize, requireTabId, terminalTargetForMode } from './terminalRequests.js';

describe('terminal requests', () => {
  it('runs Code commands on this computer and Cowork commands in the VM', () => {
    expect(planTerminalRun({ sessionName: 'code-1', mode: 'build', folder: '/work/app' })).toEqual({ owner: 'code-1', cwd: '/work/app', target: 'host' });
    expect(planTerminalRun({ sessionName: 'cowork-1', mode: 'cowork', folder: '/docs' })).toEqual({ owner: 'cowork-1', cwd: '/docs', target: 'vm' });
  });

  it('refuses other modes, a missing chat and a chat without a folder', () => {
    expect(() => planTerminalRun(null)).toThrow(/Open a chat/);
    expect(() => planTerminalRun({ sessionName: 'chat-1', mode: 'chat', folder: '/x' })).toThrow(/Code and Cowork/);
    expect(() => planTerminalRun({ sessionName: 'finance-1', mode: 'finance', folder: '/x' })).toThrow(/Code and Cowork/);
    expect(() => planTerminalRun({ sessionName: 'code-1', mode: 'build', folder: null })).toThrow(/Choose a folder/);
    expect(terminalTargetForMode('datahub')).toBeNull();
    expect(terminalTargetForMode(undefined)).toBeNull();
  });

  it('validates renderer input', () => {
    expect(requireCommand('  npm test ')).toBe('npm test');
    expect(() => requireCommand('a\nb')).toThrow();
    expect(() => requireCommand({})).toThrow();
    expect(requireTabId('tab-1')).toBe('tab-1');
    expect(() => requireTabId('')).toThrow();
    expect(() => requireTabId(7)).toThrow();
    expect(() => requireTabId('x'.repeat(101))).toThrow();
    expect(optionalTabId(undefined)).toBeUndefined();
    expect(optionalTabId(null)).toBeUndefined();
    expect(optionalTabId('t')).toBe('t');
    expect(requireInput('y\n')).toBe('y\n');
    expect(() => requireInput(1)).toThrow();
    expect(() => requireInput('x'.repeat(10_001))).toThrow();
    expect(requireSize(80)).toBe(80);
    for (const bad of [0, 1, 501, 1.5, NaN, '80', null]) expect(() => requireSize(bad)).toThrow(/Invalid terminal size/);
    expect(optionalSize(undefined)).toBeUndefined();
    expect(optionalSize(24)).toBe(24);
  });
});
