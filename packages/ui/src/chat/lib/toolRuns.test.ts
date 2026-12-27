import { describe, expect, it } from 'vitest';
import type { ChatMessage, ToolOutputItem } from '@flexcrew/client/types/chat.js';
import { foldToolRuns, isToolRunItem, toolRunSummary } from './toolRuns.js';
import { isToolOutputError } from './toolOutput.js';

const step = (id: string, label: string, content = 'ok', extra: Partial<ToolOutputItem> = {}): ToolOutputItem => ({
  type: 'tool-output', id, activityId: id, label, content, timestamp: '2026-12-16T10:00:00.000Z', ...extra,
});
const text = (id: string): ChatMessage => ({ id, role: 'assistant', content: 'Looking at it', kind: 'markdown', timestamp: '2026-12-16T10:00:00.000Z' });

describe('foldToolRuns', () => {
  it('folds steps that follow each other into one item, and keeps text between runs', () => {
    const folded = foldToolRuns([step('a', 'Read · a.ts'), step('b', 'Read · b.ts'), text('t'), step('c', 'Run · ls'), step('d', 'Read · d.ts')]);
    expect(folded.map(item => (isToolRunItem(item) ? `run:${item.steps.length}` : item.id))).toEqual(['run:2', 't', 'run:2']);
    expect((folded[0] as { id: string }).id).toBe('a');
  });

  it('leaves a lone step, a step with attachments and a step the host draws as a card on their own', () => {
    const shot = step('s', 'Screenshot', 'ok', { attachments: [{ id: 'x', name: 'shot.png', kind: 'image' } as never] });
    const card = step('c', 'Spawn subagent');
    const folded = foldToolRuns([step('a', 'Read · a.ts'), shot, step('b', 'Read · b.ts'), card, step('d', 'Read · d.ts')], item => item.id === 'c');
    expect(folded.every(item => !isToolRunItem(item))).toBe(true);
  });
});

describe('toolRunSummary', () => {
  it('counts steps by kind in plain words', () => {
    const summary = toolRunSummary([
      step('1', 'Read · a.ts'), step('2', 'Read · b.ts'), step('3', 'Text search · foo'), step('4', 'Glob find · *'),
      step('5', 'List files · apps'), step('6', 'Run · pnpm test'), step('7', 'Git blame · x'),
    ]);
    expect(summary).toEqual({ text: 'Read 2 files, searched 2 times, listed 1 folder, ran 1 command, 1 other step', failed: 0 });
  });

  it('counts failures and names the step still running', () => {
    const summary = toolRunSummary([
      step('1', 'Run · bad', '[ERROR] boom'), step('2', 'Read · a.ts'), step('3', 'Read · b.ts', '', { pending: true }),
    ]);
    expect(summary.failed).toBe(1);
    expect(summary.running).toBe('Read · b.ts');
    expect(summary.text).toBe('Read 2 files, ran 1 command');
  });
});

describe('isToolOutputError', () => {
  it('recognises the failure markers tools write', () => {
    expect(isToolOutputError('[ERROR] nope')).toBe(true);
    expect(isToolOutputError('Exit: 2')).toBe(true);
    expect(isToolOutputError('[DENIED BY USER]')).toBe(true);
    expect(isToolOutputError('Exit: 0\nall good')).toBe(false);
  });
});
