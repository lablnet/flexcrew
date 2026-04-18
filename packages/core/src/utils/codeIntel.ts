import * as path from 'path';
import { getBestSearchAdapter } from '../tools/search/adapters/grep.js';

export interface TextMatch {
  path: string;
  line: number;
  content: string;
}

export async function searchSymbol(
  root: string,
  symbol: string,
  glob: string = '*',
  maxResults: number = 100,
): Promise<TextMatch[]> {
  const adapter = await getBestSearchAdapter();
  const pattern = `\\b${escapeRegex(symbol)}\\b`;
  return adapter.search(pattern, root, glob, maxResults, true);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function findImportReferences(
  root: string,
  modulePath: string,
  maxResults: number = 100,
): Promise<TextMatch[]> {
  const adapter = await getBestSearchAdapter();
  const normalized = modulePath.replace(/\\/g, '/').replace(/\.(tsx?|jsx?|mjs|cjs)$/, '');
  const base = path.basename(normalized);
  const patterns = [
    `from ['"]${escapeRegex(normalized)}['"]`,
    `from ['"]${escapeRegex(normalized)}\\.`,
    `require\\(['"]${escapeRegex(normalized)}`,
    `import\\(['"]${escapeRegex(normalized)}`,
    `from ['"]\\.?/?${escapeRegex(base)}['"]`,
  ];

  const seen = new Set<string>();
  const results: TextMatch[] = [];

  for (const pattern of patterns) {
    const hits = await adapter.search(pattern, root, '*', maxResults, true);
    for (const hit of hits) {
      const key = `${hit.path}:${hit.line}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(hit);
      if (results.length >= maxResults) return results;
    }
  }

  return results;
}

export interface DiagnosticEntry {
  file?: string;
  line?: number;
  column?: number;
  severity: string;
  message: string;
}

export function parseTscOutput(output: string): DiagnosticEntry[] {
  const entries: DiagnosticEntry[] = [];
  const re = /^(.+)\((\d+),(\d+)\): error TS\d+: (.+)$/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(output)) !== null) {
    entries.push({
      file: match[1],
      line: parseInt(match[2], 10),
      column: parseInt(match[3], 10),
      severity: 'error',
      message: match[4],
    });
  }
  return entries;
}

export function parseEslintJson(output: string): DiagnosticEntry[] {
  try {
    const data = JSON.parse(output) as Array<{
      filePath: string;
      messages: Array<{ line?: number; column?: number; severity: number; message: string }>;
    }>;
    const entries: DiagnosticEntry[] = [];
    for (const file of data) {
      for (const msg of file.messages) {
        entries.push({
          file: file.filePath,
          line: msg.line,
          column: msg.column,
          severity: msg.severity === 2 ? 'error' : 'warning',
          message: msg.message,
        });
      }
    }
    return entries;
  } catch {
    return [];
  }
}

export function formatDiagnostics(entries: DiagnosticEntry[], limit: number = 50): string {
  if (entries.length === 0) return 'No diagnostics parsed.';
  const lines = entries.slice(0, limit).map((d) => {
    const loc = d.file
      ? `${d.file}${d.line ? `:${d.line}` : ''}${d.column ? `:${d.column}` : ''}`
      : '(unknown)';
    return `${d.severity.toUpperCase()} ${loc} — ${d.message}`;
  });
  const suffix = entries.length > limit ? `\n... and ${entries.length - limit} more` : '';
  return `${entries.length} diagnostic(s):\n${lines.join('\n')}${suffix}`;
}