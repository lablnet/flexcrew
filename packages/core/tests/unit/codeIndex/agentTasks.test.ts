import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildAgentTasks, runHiddenCheck, writeTaskProject } from '../../../src/services/codeIndex/benchmark/agentTasks.js';
import { agentMarkdown, summarizeAgentRuns, type AgentRun } from '../../../src/services/codeIndex/benchmark/agentReport.js';

const roots: string[] = [];
const temporary = () => { const root = mkdtempSync(join(tmpdir(), 'flexcrew-agent-task-')); roots.push(root); return root; };
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

describe('agent tasks', () => {
  const tasks = buildAgentTasks();
  it('are several files deep and hidden among filler files', () => {
    expect(tasks.map(task => task.name)).toEqual(['find-and-fix-discount', 'rename-across-files', 'add-parameter-through-callers']);
    for (const task of tasks) {
      expect(Object.keys(task.files).length).toBeGreaterThan(50);
      expect(Object.keys(task.oracle).length).toBeGreaterThanOrEqual(1);
      // The request never gives away the file to open.
      expect(task.prompt).not.toMatch(/\.ts\b|src\//);
    }
  });
  for (const task of tasks) {
    it(`${task.name}: the project as given fails its check and the oracle's solution passes`, () => {
      const broken = temporary(); const solved = temporary();
      writeTaskProject(task, broken); writeTaskProject(task, solved, true);
      const before = runHiddenCheck(broken, task.check, temporary());
      expect(before.passed, 'the unsolved project must fail').toBe(false);
      const after = runHiddenCheck(solved, task.check, temporary());
      expect(after.output).toBe('');
      expect(after.passed).toBe(true);
    });
  }
  it('rejects a half-done rename', () => {
    const task = tasks[1]!;
    const root = temporary();
    writeTaskProject({ ...task, files: { ...task.files, ...task.oracle, 'src/api/handlers.ts': task.files['src/api/handlers.ts']! } }, root);
    expect(runHiddenCheck(root, task.check, temporary()).passed).toBe(false);
  });
});

describe('agent report', () => {
  const run = (task: string, mode: 'off' | 'on', success: boolean, toolCalls: number, inputTokens: number | null = 1000): AgentRun => ({ task, iteration: 1, mode, success, milliseconds: 4000, toolCalls, indexCalls: mode === 'on' ? 2 : 0, inputTokens, outputTokens: 100, estimatedUsd: inputTokens === null ? null : 0.01 });
  it('counts passes and averages per task and mode', () => {
    const summary = summarizeAgentRuns([run('a', 'off', false, 10), run('a', 'off', true, 6), run('a', 'on', true, 4), run('b', 'on', true, 3)]);
    expect(summary.a!.off).toMatchObject({ runs: 2, successes: 1, meanToolCalls: 8, totalUsd: 0.02 });
    expect(summary.a!.on).toMatchObject({ runs: 1, successes: 1 });
    expect(summary.b!.off.runs).toBe(0);
  });
  it('does not invent token counts a provider did not report', () => {
    expect(summarizeAgentRuns([run('a', 'off', true, 1, null)]).a!.off).toMatchObject({ meanInputTokens: null, totalUsd: null });
    expect(agentMarkdown([run('a', 'off', true, 1, null)], 'm')).toContain('n/a');
  });
});
