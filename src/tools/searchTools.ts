import { z } from 'zod';
import { minimatch } from 'minimatch';
import { CoreTool } from './base.js';
import { Workspace } from '../core/workspace.js';
import { getBestSearchAdapter } from './adapters/grep.js';
import { FilenameSearchAdapter, SymbolSearchAdapter } from './adapters/filename.js';

export function setWorkspace(ws: Workspace): void {
  CoreTool.setWorkspace(ws);
}

const filenameAdapter = new FilenameSearchAdapter();
const symbolAdapter = new SymbolSearchAdapter();

const textSearchSchema = z.object({
  query: z.string().describe('Search query text'),
  glob: z.string().optional().describe('Optional glob pattern to filter files, defaults to \'*\''),
  max_results: z.number().optional().describe('Maximum number of results to return, defaults to 50')
});

export class TextSearchTool extends CoreTool<typeof textSearchSchema> {
  name = 'text_search';
  description = 'Search file contents using the best available engine (ripgrep if installed, else NodeJS). This is the primary search tool for finding code, strings, comments, etc.';
  schema = textSearchSchema;

  async _call({ query, glob = '*', max_results = 50 }: z.infer<typeof textSearchSchema>): Promise<string> {
    const ws = this.workspace;
    const textAdapter = await getBestSearchAdapter();
    const results = await textAdapter.search(
      query,
      ws.root,
      glob,
      max_results,
      false // case-insensitive
    );

    if (results.length === 0) {
      return `No matches for text search: '${query}'`;
    }

    return results
      .map(r => `${r.path}:${r.line}: ${r.content}`)
      .join('\n');
  }
}

const filenameSearchSchema = z.object({
  query: z.string().describe('Name fragment of the file'),
  max_results: z.number().optional().describe('Maximum results, defaults to 30')
});

export class FilenameSearchTool extends CoreTool<typeof filenameSearchSchema> {
  name = 'filename_search';
  description = 'Search for files by name or path fragment.';
  schema = filenameSearchSchema;

  async _call({ query, max_results = 30 }: z.infer<typeof filenameSearchSchema>): Promise<string> {
    const ws = this.workspace;
    const results = await filenameAdapter.search(query, ws.root, '*', max_results, false);
    if (results.length === 0) {
      return `No files matching name search: '${query}'`;
    }
    return results.map(r => r.path).join('\n');
  }
}

const symbolSearchSchema = z.object({
  query: z.string().describe('Symbol name or fragment to find'),
  max_results: z.number().optional().describe('Maximum results, defaults to 30')
});

export class SymbolSearchTool extends CoreTool<typeof symbolSearchSchema> {
  name = 'symbol_search';
  description = 'Find function, class, struct, or other symbol definitions (lightweight regex based).';
  schema = symbolSearchSchema;

  async _call({ query, max_results = 30 }: z.infer<typeof symbolSearchSchema>): Promise<string> {
    const ws = this.workspace;
    const results = await symbolAdapter.search(query, ws.root, '*', max_results, false);
    if (results.length === 0) {
      return `No symbols found for '${query}'`;
    }
    return results.map(r => `${r.path}:${r.line}: ${r.content}`).join('\n');
  }
}

const globFindSchema = z.object({
  pattern: z.string().describe('Glob pattern to search for'),
  max_results: z.number().optional().describe('Maximum results, defaults to 50')
});

export class GlobFindTool extends CoreTool<typeof globFindSchema> {
  name = 'glob_find';
  description = 'Find files matching a glob pattern (e.g. \'**/*.py\', \'*.tsx\', \'src/**/*.ts\').';
  schema = globFindSchema;

  async _call({ pattern, max_results = 50 }: z.infer<typeof globFindSchema>): Promise<string> {
    const ws = this.workspace;
    const files = ws.listFiles();
    
    const results: string[] = [];
    for (const f of files) {
      // Check if matches glob pattern
      if (minimatch(f, pattern, { dot: true, matchBase: true })) {
        results.push(f);
        if (results.length >= max_results) {
          break;
        }
      }
    }

    if (results.length === 0) {
      return `No files for glob: ${pattern}`;
    }
    return results.join('\n');
  }
}

export const textSearchTool = new TextSearchTool();
export const filenameSearchTool = new FilenameSearchTool();
export const symbolSearchTool = new SymbolSearchTool();
export const globFindTool = new GlobFindTool();

export const SEARCH_TOOLS = [textSearchTool, filenameSearchTool, symbolSearchTool, globFindTool];
