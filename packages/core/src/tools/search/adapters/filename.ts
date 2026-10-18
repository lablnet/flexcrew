import * as fs from 'fs';
import * as path from 'path';
import { minimatch } from 'minimatch';
import { SearchAdapter, SearchResult } from '../../../types/search.js';
import type { Workspace } from '../../../workspace/Workspace.js';

export class FilenameSearchAdapter implements SearchAdapter {
  name = 'filename';

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async search(
    query: string,
    root: string,
    globPattern: string = '*',
    maxResults: number = 100,
    caseSensitive: boolean = false
  ): Promise<SearchResult[]> {
    const results: SearchResult[] = [];
    const q = caseSensitive ? query : query.toLowerCase();

    const walk = (dir: string) => {
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch (e) {
        return;
      }

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        const relPath = path.relative(root, fullPath);

        if (
          entry.name.startsWith('.') ||
          entry.name === 'node_modules' ||
          entry.name === 'dist' ||
          entry.name === 'build' ||
          entry.name === '__pycache__' ||
          entry.name === '.venv'
        ) {
          continue;
        }

        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile()) {
          const relPathNormalized = relPath.replace(/\\/g, '/');
          const hay = caseSensitive ? relPathNormalized : relPathNormalized.toLowerCase();

          if (hay.includes(q) || minimatch(entry.name, `*${query}*`, { dot: true })) {
            results.push({
              path: relPathNormalized,
              line: 0,
              content: entry.name,
              matchType: 'filename'
            });

            if (results.length >= maxResults) {
              return;
            }
          }
        }
      }
    };

    walk(root);
    return results;
  }
}

export class SymbolSearchAdapter implements SearchAdapter {
  name = 'symbol';

  // Define regexes for common signatures (Python, JS/TS, Rust)
  private PATTERNS = [
    /^\s*(def|async def)\s+([a-zA-Z_][\w]*)/gm,
    /^\s*class\s+([a-zA-Z_][\w]*)/gm,
    /^\s*(export\s+)?(function|const|let|var|class|interface|type)\s+([a-zA-Z_][\w]*)/gm,
    /^\s*(pub\s+)?(fn|struct|enum|trait|impl)\s+([a-zA-Z_][\w]*)/gm
  ];

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async search(
    query: string,
    root: string,
    globPattern: string = '*',
    maxResults: number = 100,
    caseSensitive: boolean = false,
    workspace?: Workspace
  ): Promise<SearchResult[]> {
    const results: SearchResult[] = [];
    const q = caseSensitive ? query : query.toLowerCase();

    const walk = (dir: string) => {
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch (e) {
        return;
      }

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        const relPath = path.relative(root, fullPath);

        if (workspace?.isIgnored(fullPath)) continue;

        if (
          entry.name.startsWith('.') ||
          entry.name === 'node_modules' ||
          entry.name === 'dist' ||
          entry.name === 'build' ||
          entry.name === '__pycache__' ||
          entry.name === '.venv'
        ) {
          continue;
        }

        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile()) {
          if (globPattern !== '*' && !minimatch(entry.name, globPattern, { dot: true })) {
            continue;
          }

          try {
            const content = fs.readFileSync(fullPath, { encoding: 'utf-8' });
            for (const pat of this.PATTERNS) {
              // reset regex index
              pat.lastIndex = 0;
              let match;
              while ((match = pat.exec(content)) !== null) {
                // Determine the symbol name from capture groups
                // Group 3 is often name in JS/TS, group 2 for python, or we match whole match
                const symbolName = match[3] || match[2] || match[0];
                const sym = caseSensitive ? symbolName : symbolName.toLowerCase();

                if (sym.includes(q)) {
                  // calculate line number
                  const index = match.index;
                  const lineNo = content.substring(0, index).split('\n').length;
                  results.push({
                    path: relPath.replace(/\\/g, '/'),
                    line: lineNo,
                    content: match[0].trim().slice(0, 120),
                    matchType: 'symbol'
                  });

                  if (results.length >= maxResults) {
                    return;
                  }
                }
              }
            }
          } catch (e) {
            // ignore
          }
        }
      }
    };

    walk(root);
    return results;
  }
}
