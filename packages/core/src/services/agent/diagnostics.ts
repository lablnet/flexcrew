import * as fs from 'node:fs';
import * as path from 'node:path';
import { getProjectStoreDir } from '../../paths/flexcrewPaths.js';
import type { AgentConfig } from '../../types/core.js';

export interface ModelDiagnostic {
  event: 'model:start' | 'model:complete' | 'model:error';
  stream: boolean;
  durationMs?: number;
}

/** Opt-in metadata only: never write prompts, answers, keys, tool arguments, or raw errors. */
export function recordModelDiagnostic(config: AgentConfig, event: ModelDiagnostic): void {
  if (!config.verbose) return;
  const entry = { timestamp: new Date().toISOString(), model: config.model, ...event };
  try {
    const filename = path.join(getProjectStoreDir(config.projectRoot), 'runtime-diagnostics.jsonl');
    if (fs.existsSync(filename) && fs.statSync(filename).size > 1024 * 1024) fs.truncateSync(filename, 0);
    fs.appendFileSync(filename, JSON.stringify(entry) + '\n', { mode: 0o600 });
    console.info('[FlexCrew diagnostic]', JSON.stringify(entry));
  } catch { /* Diagnostics must not interrupt a conversation. */ }
}
