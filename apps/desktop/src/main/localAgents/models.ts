import { execFile, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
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
  'grok-cli': [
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
      continue;
    }
    const bulletMatch = /^\*\s+([a-z0-9][a-z0-9._:/-]*)(?:\s+\(([^)]+)\))?$/i.exec(line);
    if (bulletMatch) {
      models.push({ id: bulletMatch[1], name: bulletMatch[1] });
    }
  }
  return models;
}

async function queryCodexAppServer(command: string, prefix: string[]): Promise<DiscoveredModel[]> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (models: DiscoveredModel[]) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { child.kill(); } catch {}
      resolve(models);
    };
    const child = spawn(command, [...prefix, 'app-server'], {
      cwd: tmpdir(),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const timer = setTimeout(() => finish([]), 12_000);
    child.on('error', () => finish([]));
    child.on('close', () => finish([]));

    let buffer = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line) as {
            id?: number;
            result?: { data?: Array<{ id?: string; model?: string; displayName?: string; hidden?: boolean }> };
          };
          if (msg.id === 1) {
            child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'initialized', params: {} }) + '\n');
            child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'model/list', params: {} }) + '\n');
          } else if (msg.id === 2) {
            const items = Array.isArray(msg.result?.data) ? msg.result.data : [];
            const models = items
              .filter((item) => item && item.hidden !== true && (item.id || item.model))
              .map((item) => {
                const modelId = (item.id ?? item.model)!;
                return { id: modelId, name: item.displayName || modelId };
              });
            finish(models);
            return;
          }
        } catch {
          // Ignore non-JSON lines.
        }
      }
    });

    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { clientInfo: { name: 'flexcrew', version: '0.1.0' } },
      }) + '\n'
    );
  });
}

async function readCodexModelsCache(): Promise<DiscoveredModel[]> {
  try {
    const codexHome = process.env.CODEX_HOME || join(homedir(), '.codex');
    const raw = await readFile(join(codexHome, 'models_cache.json'), 'utf8');
    const parsed = JSON.parse(raw) as {
      models?: Array<{ slug?: string; display_name?: string; visibility?: string; hidden?: boolean }>;
    };
    if (!Array.isArray(parsed.models)) return [];
    return parsed.models
      .filter((item) => item?.slug && item.hidden !== true && item.visibility !== 'hide')
      .map((item) => ({ id: item.slug!, name: item.display_name || item.slug! }));
  } catch {
    return [];
  }
}

async function readGrokModelsCache(): Promise<DiscoveredModel[]> {
  try {
    const grokHome = process.env.GROK_HOME || join(homedir(), '.grok');
    const raw = await readFile(join(grokHome, 'models_cache.json'), 'utf8');
    const parsed = JSON.parse(raw) as {
      models?: Record<string, { info?: { id?: string; name?: string; hidden?: boolean } }>;
    };
    if (!parsed.models || typeof parsed.models !== 'object') return [];
    return Object.entries(parsed.models)
      .filter(([, entry]) => entry?.info?.hidden !== true)
      .map(([key, entry]) => {
        const modelId = entry?.info?.id || key;
        return { id: modelId, name: entry?.info?.name || modelId };
      });
  } catch {
    return [];
  }
}

async function queryCliModels(id: LocalAgentId): Promise<DiscoveredModel[]> {
  const binary = findLocalAgent(id);
  if (id === 'codex-cli') {
    const live = binary ? await queryCodexAppServer(binary.command, binary.prefix) : [];
    if (live.length) return live;
    return readCodexModelsCache();
  }
  if (id === 'grok-cli') {
    const cached = await readGrokModelsCache();
    if (cached.length) return cached;
  }
  if (id !== 'antigravity-cli' && id !== 'cursor-cli' && id !== 'grok-cli') return [];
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
