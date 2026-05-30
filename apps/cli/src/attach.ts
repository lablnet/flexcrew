import * as fs from 'fs';
import * as path from 'path';
import type { AgentConfig } from '@flexcrew/core/types/core.js';
import type { CodingAgent } from '@flexcrew/core/agent/CodingAgent.js';
import { ingestAttachmentPaths, getProjectStoreDir } from '@flexcrew/core';

export function resolveAttachPaths(paths: string[], cwd: string): string[] {
  const resolved: string[] = [];
  for (const raw of paths) {
    const p = path.resolve(cwd, raw);
    if (!fs.existsSync(p)) {
      console.error(`Warning: attachment not found, skipping: ${raw}`);
      continue;
    }
    resolved.push(p);
  }
  return resolved;
}

export function attachFilesToAgent(agent: CodingAgent, config: AgentConfig, paths: string[]): void {
  if (paths.length === 0) return;
  const storeRoot = config.sessionStoreRoot ?? getProjectStoreDir(config.projectRoot);
  const sessionName = config.sessionName ?? 'default';
  ingestAttachmentPaths(agent, paths, storeRoot, sessionName);
}