import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import type {
  LocalAgentId,
  ModelDiscovery,
} from '@flexcrew/core/services/settings/types.js';
import { findLocalAgent } from './detection.js';

type DiscoveredModel = ModelDiscovery['models'][number];

const ANSI_PATTERN = /\x1b\[[0-9;]*[a-zA-Z]/g;

const fallbackModels: Record<LocalAgentId, DiscoveredModel[]> = {
  'codex-cli': [
    { id: 'default', name: 'CLI default' },
    { id: 'gpt-5.4', name: 'GPT-5.4' },
    { id: 'gpt-5.3-codex', name: 'GPT-5.3 Codex' },
    { id: 'o3', name: 'o3' },
    { id: 'o4-mini', name: 'o4-mini' },
  ],
  'claude-cli': [
    { id: 'default', name: 'CLI default' },
    { id: 'sonnet', name: 'Claude Sonnet (latest)' },
    { id: 'opus', name: 'Claude Opus (latest)' },
    { id: 'haiku', name: 'Claude Haiku (latest)' },
  ],
  'cursor-cli': [
    { id: 'default', name: 'CLI default' },
    { id: 'auto', name: 'Auto' },
  ],
  'antigravity-cli': [
    { id: 'default', name: 'CLI default' },
  ],
};

function mergeModels(...groups: DiscoveredModel[][]): DiscoveredModel[] {
  const seen = new Set<string>();
  const result: DiscoveredModel[] = [];
  for (const group of groups) {
    for (const model of group) {
      if (!model.id || seen.has(model.id)) continue;
      seen.add(model.id);
      result.push(model);
    }
  }
  return result;
}

/** Parse human-readable `cli models` output such as `id   Display Name` or `id - Display Name`. */
export function parseCliModelList(output: string): DiscoveredModel[] {
  const models: DiscoveredModel[] = [];
  const cleaned = output.replace(ANSI_PATTERN, '');
  for (const rawLine of cleaned.split(/[\r\n]+/)) {
    const line = rawLine.trim();
    if (!line || /fetching available models/i.test(line)) continue;
    const columnMatch = /^([a-z0-9][a-z0-9._:/-]*)(?:\t+|\s{2,})(.+)$/i.exec(line);
    if (columnMatch) {
      models.push({ id: columnMatch[1], name: columnMatch[2].trim() });
      continue;
    }
    const dashMatch = /^([a-z0-9][a-z0-9._:/-]*)\s+-\s+(.+)$/i.exec(line);
    if (dashMatch) {
      models.push({ id: dashMatch[1], name: dashMatch[2].trim() });
    }
  }
  return models;
}

async function queryCliModels(id: LocalAgentId): Promise<DiscoveredModel[]> {
  if (id !== 'antigravity-cli' && id !== 'cursor-cli') return [];
  const binary = findLocalAgent(id);
  if (!binary) return [];
  try {
    const { stdout, stderr } = await promisify(execFile)(
      binary.command,
      [...binary.prefix, 'models'],
      { cwd: tmpdir(), timeout: 25_000, maxBuffer: 512 * 1024, windowsHide: true }
    );
    return parseCliModelList(`${stdout}\n${stderr}`);
  } catch {
    return [];
  }
}

/** Discover available models for a local agent CLI, falling back to known defaults. */
export async function discoverLocalAgentModels(id: LocalAgentId): Promise<ModelDiscovery> {
  const discovered = await queryCliModels(id);
  const models = mergeModels(
    [{ id: 'default', name: 'CLI default' }],
    discovered,
    fallbackModels[id]
  );
  return {
    models,
    fetchedAt: new Date().toISOString(),
    cached: false,
  };
}
