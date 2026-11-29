import { describe, expect, it } from 'vitest';
import { InstantPlanner, type ParsingPlanner, type PlanRequest } from '../../../src/services/flexPilot/index.js';

function fallback() {
  const asked: PlanRequest[] = [];
  const planner: ParsingPlanner = {
    parserOptions: () => ({ width: 1000, height: 1000, space: 'norm1000', platform: 'darwin' }),
    async *plan(request) {
      asked.push(request);
      yield 'say "model"\n';
    },
  };
  return { planner, asked };
}

async function text(planner: InstantPlanner, request: PlanRequest): Promise<string> {
  let out = '';
  for await (const chunk of planner.plan(request, new AbortController().signal)) out += typeof chunk === 'string' ? chunk : '';
  return out;
}

const size = () => ({ width: 800, height: 600 });

describe('instant commands in place of the planner', () => {
  it('answers an exact phrase on the first turn in the frame\'s pixels', async () => {
    const f = fallback();
    const planner = new InstantPlanner({ fallback: f.planner, platform: 'darwin', app: 'Notes', size });
    const request: PlanRequest = { task: 'undo', mode: 'background', frame: {}, turn: 1 };
    expect(planner.parserOptions(request)).toEqual({ width: 800, height: 600, space: 'pixels', platform: 'darwin' });
    expect(await text(planner, request)).toBe('press cmd+z\ndone "undo"\n');
    expect(f.asked).toEqual([]);
  });

  it('scrolls at the middle of the frame', async () => {
    const planner = new InstantPlanner({ fallback: fallback().planner, platform: 'darwin', app: null, size });
    expect(await text(planner, { task: 'scroll down', mode: 'background', frame: {}, turn: 1 })).toMatch(/^scroll 400 300 0 \d+\ndone "scroll down"\n$/);
  });

  it('leaves tasks, later turns and missing frames to the planner', async () => {
    const f = fallback();
    const planner = new InstantPlanner({ fallback: f.planner, platform: 'darwin', app: null, size });
    const task: PlanRequest = { task: 'undo the last edit and save it', mode: 'background', frame: {}, turn: 1 };
    expect(planner.parserOptions(task).space).toBe('norm1000');
    expect(await text(planner, task)).toBe('say "model"\n');
    expect(await text(planner, { task: 'undo', mode: 'background', frame: {}, turn: 2 })).toBe('say "model"\n');
    const blind = new InstantPlanner({ fallback: f.planner, platform: 'darwin', app: null, size: () => null });
    expect(await text(blind, { task: 'undo', mode: 'background', turn: 1 })).toBe('say "model"\n');
    expect(f.asked).toHaveLength(3);
  });

  it('keeps browser-only shortcuts to a browser', async () => {
    const f = fallback();
    const inNotes = new InstantPlanner({ fallback: f.planner, platform: 'darwin', app: 'Notes', size });
    expect(await text(inNotes, { task: 'go back', mode: 'background', frame: {}, turn: 1 })).toBe('say "model"\n');
    const inSafari = new InstantPlanner({ fallback: f.planner, platform: 'darwin', app: 'Safari', size });
    expect(await text(inSafari, { task: 'go back', mode: 'background', frame: {}, turn: 1 })).toContain('press cmd+[');
  });
});
