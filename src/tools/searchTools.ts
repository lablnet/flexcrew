import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { minimatch } from 'minimatch';
import { Workspace } from '../core/workspace.js';
import { getBestSearchAdapter } from './adapters/grep.js';
import { FilenameSearchAdapter, SymbolSearchAdapter } from './adapters/filename.js';

let _workspace: Workspace | null = null;

export function setWorkspace(ws: Workspace): void {
  _workspace = ws;
}

function requireWorkspace(): Workspace {
  if (!_workspace) {
    throw new Error('Workspace not configured for search tools');
  }
  return _workspace;
}

const filenameAdapter = new FilenameSearchAdapter();
const symbolAdapter = new SymbolSearchAdapter();

export const textSearchTool = tool(
  async ({ query, glob = '*', max_results = 50 }) => {
    const ws = requireWorkspace();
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
  },
  {
    name: 'text_search',
    description: 'Search file contents using the best available engine (ripgrep if installed, else NodeJS). This is the primary search tool for finding code, strings, comments, etc.',
    schema: z.object({
      query: z.string().describe('Search query text'),
      glob: z.string().optional().describe('Optional glob pattern to filter files, defaults to \'*\''),
      max_results: z.number().optional().describe('Maximum number of results to return, defaults to 50')
    })
  }
);

export const filenameSearchTool = tool(
  async ({ query, max_results = 30 }) => {
    const ws = requireWorkspace();
    const results = await filenameAdapter.search(query, ws.root, '*', max_results, false);
    if (results.length === 0) {
      return `No files matching name search: '${query}'`;
    }
    return results.map(r => r.path).join('\n');
  },
  {
    name: 'filename_search',
    description: 'Search for files by name or path fragment.',
    schema: z.object({
      query: z.string().describe('Name fragment of the file'),
      max_results: z.number().optional().describe('Maximum results, defaults to 30')
    })
  }
);

export const symbolSearchTool = tool(
  async ({ query, max_results = 30 }) => {
    const ws = requireWorkspace();
    const results = await symbolAdapter.search(query, ws.root, '*', max_results, false);
    if (results.length === 0) {
      return `No symbols found for '${query}'`;
    }
    return results.map(r => `${r.path}:${r.line}: ${r.content}`).join('\n');
  },
  {
    name: 'symbol_search',
    description: 'Find function, class, struct, or other symbol definitions (lightweight regex based).',
    schema: z.object({
      query: z.string().describe('Symbol name or fragment to find'),
      max_results: z.number().optional().describe('Maximum results, defaults to 30')
    })
  }
);

export const globFindTool = tool(
  async ({ pattern, max_results = 50 }) => {
    const ws = requireWorkspace();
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
  },
  {
    name: 'glob_find',
    description: 'Find files matching a glob pattern (e.g. \'**/*.py\', \'*.tsx\', \'src/**/*.ts\').',
    schema: z.object({
      pattern: z.string().describe('Glob pattern to search for'),
      max_results: z.number().optional().describe('Maximum results, defaults to 50')
    })
  }
);

export const SEARCH_TOOLS = [textSearchTool, filenameSearchTool, symbolSearchTool, globFindTool];
