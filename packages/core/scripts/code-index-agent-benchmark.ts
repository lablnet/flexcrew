import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { CodingAgent } from '../src/agent/CodingAgent.js';
import { DEFAULT_AGENT_CONFIG } from '../src/agent/constants.js';
import { createAgentScope } from '../src/agent/scope.js';
import { Workspace } from '../src/workspace/Workspace.js';
import { codeIndexFor, controlCodeIndex } from '../src/services/codeIndex/runtime.js';

const cases = [
  { name: 'paused-queue', file: 'queue.js', source: 'export function nextPending(pending, paused) { return pending[0] ?? null; }', prompt: 'Fix nextPending: paused queues return null, otherwise return the first item or null when empty. Preserve the export.', checks: 'assert.equal(m.nextPending(["a"],true),null); assert.equal(m.nextPending(["a"],false),"a"); assert.equal(m.nextPending([],false),null);' },
  { name: 'zero-amount', file: 'billing.ts', source: 'export function totalAmount(items: { amount: number }[]): number { return items.reduce((sum, item) => sum + (item.amount || 10), 0); }', prompt: 'Fix totalAmount: sum the supplied amounts exactly, including zero and negative amounts, and return zero for an empty list. Preserve the TypeScript export and types.', checks: 'assert.equal(m.totalAmount([{amount:0}]),0); assert.equal(m.totalAmount([{amount:2},{amount:-1}]),1); assert.equal(m.totalAmount([]),0);' },
];

/** Optional paid evaluation: actual FlexCrew agents, isolated fixture copies, hidden acceptance checks. */
export async function runAgentBenchmarks(temporary: string, repetitions: number, model: string) {
  if (!model.includes(':')) throw new Error('--agent requires an explicit --model provider:model and provider credentials in the environment');
  const rows = [];
  for (let iteration = 1; iteration <= repetitions; iteration++) {
    for (const task of cases) {
      for (const mode of iteration % 2 ? ['off', 'on'] as const : ['on', 'off'] as const) {
        const root = path.join(temporary, `${task.name}-${iteration}-${mode}`); fs.mkdirSync(root);
        const filler = Array.from({ length: 40 }, (_, n) => `export function helper${n}(value) { return value + ${n}; }`).join('\n');
        fs.writeFileSync(path.join(root, task.file), task.source + '\n' + filler);
        const ws = new Workspace(root);
        await controlCodeIndex(ws, mode === 'on' ? 'enable' : 'disable');
        if (mode === 'on') await codeIndexFor(ws).refresh();
        let agent: CodingAgent | undefined;
        const usage: Array<{ inputTokens: number; outputTokens: number; usd: number }> = [];
        let toolCalls = 0; let indexCalls = 0;
        const trace: Array<{ tool: string; input: unknown }> = [];
        const started = performance.now();
        let success = false; let error: string | undefined;
        const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 180_000);
        try {
          agent = new CodingAgent({ ...DEFAULT_AGENT_CONFIG, projectRoot: root, model, agentMode: 'build', stream: false, headless: true, persistHistory: false, autoApproveEdits: true, permissionMode: 'accept-edits', maxTurns: 12, maxBudgetUsd: 2, onlyTools: ['symbol_search', 'text_search', 'read_file', 'edit_file', 'write_file', 'code_index'] }, ws);
          agent.scope = createAgentScope({ sessionName: `${task.name}-${mode}-${iteration}`, workspace: ws, onModelUsage: item => usage.push(item) });
          agent.onToolStart = (name, input) => { toolCalls++; if (name === 'code_index') indexCalls++; trace.push({ tool: name, input }); };
          await agent.invoke(task.prompt, undefined, 12, { signal: controller.signal });
          const transformed = ts.transpileModule(fs.readFileSync(path.join(root, task.file), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
          const checked = path.join(temporary, `checked-${task.name}-${iteration}-${mode}.mjs`); fs.writeFileSync(checked, transformed);
          const checks = `import assert from 'node:assert/strict'; import * as m from ${JSON.stringify(pathToFileURL(checked).href)}; ${task.checks}`;
          execFileSync(process.execPath, ['--input-type=module', '-e', checks], { timeout: 10_000, stdio: 'pipe', env: { ELECTRON_RUN_AS_NODE: '1', PATH: process.env.PATH } });
          success = true;
        } catch (cause) { error = cause instanceof Error ? cause.message.slice(0, 1000) : String(cause); }
        finally { clearTimeout(timer); await codeIndexFor(ws).stop(); }
        const cacheCounts = (agent?.context.state.messages ?? []).map(message => (message as unknown as { usage_metadata?: { input_token_details?: { cache_read?: number } } }).usage_metadata?.input_token_details?.cache_read).filter((value): value is number => typeof value === 'number');
        rows.push({ task: task.name, corpusHash: createHash('sha256').update(task.source + '\n' + filler).digest('hex'), iteration, mode, model, success, milliseconds: performance.now() - started, toolCalls, indexCalls, inputTokens: usage.length ? usage.reduce((sum, item) => sum + item.inputTokens, 0) : null, outputTokens: usage.length ? usage.reduce((sum, item) => sum + item.outputTokens, 0) : null, cachedInputTokens: cacheCounts.length ? cacheCounts.reduce((sum, count) => sum + count, 0) : null, estimatedUsd: usage.length ? usage.reduce((sum, item) => sum + item.usd, 0) : null, cacheIsolation: 'Provider caching is not controlled; cache counts are reported when available.', trace, error });
      }
    }
  }
  return rows;
}
