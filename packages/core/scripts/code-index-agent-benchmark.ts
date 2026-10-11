import * as fs from 'node:fs';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import { CodingAgent } from '../src/agent/CodingAgent.js';
import { DEFAULT_AGENT_CONFIG } from '../src/agent/constants.js';
import { createAgentScope } from '../src/agent/scope.js';
import { Workspace } from '../src/workspace/Workspace.js';
import { codeIndexFor, controlCodeIndex } from '../src/services/codeIndex/runtime.js';
import { buildAgentTasks, runHiddenCheck, writeTaskProject } from '../src/services/codeIndex/benchmark/agentTasks.js';
import type { AgentRun } from '../src/services/codeIndex/benchmark/agentReport.js';

/**
 * Optional paid evaluation: real FlexCrew agents on multi-file tasks, each in an isolated copy of a
 * project, judged by a hidden check that compiles and runs the result. The tasks and their oracle
 * solutions are validated without a model in `tests/unit/codeIndex/agentTasks.test.ts`.
 */
export async function runAgentBenchmarks(temporary: string, repetitions: number, model: string): Promise<Array<AgentRun & { trace: Array<{ tool: string; input: unknown }> }>> {
  if (!model.includes(':')) throw new Error('--agent requires an explicit --model provider:model and provider credentials in the environment');
  const tasks = buildAgentTasks();
  const rows: Array<AgentRun & { trace: Array<{ tool: string; input: unknown }> }> = [];
  for (let iteration = 1; iteration <= repetitions; iteration++) {
    for (const task of tasks) {
      // Alternate which mode goes first so neither always benefits from a warm provider cache.
      for (const mode of iteration % 2 ? ['off', 'on'] as const : ['on', 'off'] as const) {
        const root = path.join(temporary, `${task.name}-${iteration}-${mode}`);
        fs.mkdirSync(root, { recursive: true });
        writeTaskProject(task, root);
        const ws = new Workspace(root);
        await controlCodeIndex(ws, mode === 'on' ? 'enable' : 'disable');
        if (mode === 'on') await codeIndexFor(ws).refresh();
        const usage: Array<{ inputTokens: number; outputTokens: number; usd: number }> = [];
        const trace: Array<{ tool: string; input: unknown }> = [];
        let toolCalls = 0; let indexCalls = 0;
        const started = performance.now();
        let success = false; let error: string | undefined;
        const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 240_000);
        try {
          const agent = new CodingAgent({ ...DEFAULT_AGENT_CONFIG, projectRoot: root, model, agentMode: 'build', stream: false, headless: true, persistHistory: false, autoApproveEdits: true, permissionMode: 'accept-edits', maxTurns: 20, maxBudgetUsd: 2, onlyTools: ['symbol_search', 'text_search', 'read_file', 'edit_file', 'write_file', 'code_index'] }, ws);
          agent.scope = createAgentScope({ sessionName: `${task.name}-${mode}-${iteration}`, workspace: ws, onModelUsage: item => usage.push(item) });
          agent.onToolStart = (name, input) => { toolCalls++; if (name === 'code_index') indexCalls++; trace.push({ tool: name, input }); };
          await agent.invoke(task.prompt, undefined, 20, { signal: controller.signal });
          const checked = runHiddenCheck(root, task.check, path.join(temporary, `check-${task.name}-${iteration}-${mode}`));
          success = checked.passed;
          if (!checked.passed) error = checked.output;
        } catch (cause) { error = cause instanceof Error ? cause.message.slice(0, 1000) : String(cause); }
        finally { clearTimeout(timer); await codeIndexFor(ws).stop(); }
        rows.push({
          task: task.name, iteration, mode, success, milliseconds: performance.now() - started, toolCalls, indexCalls,
          inputTokens: usage.length ? usage.reduce((sum, item) => sum + item.inputTokens, 0) : null,
          outputTokens: usage.length ? usage.reduce((sum, item) => sum + item.outputTokens, 0) : null,
          estimatedUsd: usage.length ? usage.reduce((sum, item) => sum + item.usd, 0) : null, trace, error,
        });
      }
    }
  }
  return rows;
}
