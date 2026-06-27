import { isProtectedSkillPath } from '../../../services/skills/SkillProtection.js';
import * as fs from 'fs';
import * as path from 'path';
import { execSync, spawnSync } from 'child_process';
import { minimatch } from 'minimatch';
import { SearchAdapter, SearchResult } from '../../../types/search.js';

export class BasicGrepAdapter implements SearchAdapter {
  name = 'basic_grep';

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
        if (isProtectedSkillPath(fullPath)) continue;

        // Simple ignore check (skip common binary/git dirs)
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
            const lines = content.split('\n');
            for (let i = 0; i < lines.length; i++) {
              const line = lines[i];
              const lineText = caseSensitive ? line : line.toLowerCase();
              if (lineText.includes(q)) {
                results.push({
                  path: relPath.replace(/\\/g, '/'),
                  line: i + 1,
                  content: line.trim().slice(0, 200),
                  matchType: 'text'
                });

                if (results.length >= maxResults) {
                  return;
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

export class RipgrepAdapter implements SearchAdapter {
  name = 'ripgrep';

  async isAvailable(): Promise<boolean> {
    try {
      execSync('which rg', { stdio: 'ignore' });
      return true;
    } catch (e) {
      return false;
    }
  }

  async search(
    query: string,
    root: string,
    globPattern: string = '*',
    maxResults: number = 100,
    caseSensitive: boolean = false
  ): Promise<SearchResult[]> {
    const args = ['--line-number', '--no-heading', '--color', 'never', '--max-columns', '200'];
    if (!caseSensitive) {
      args.push('-i');
    }
    if (globPattern !== '*') {
      args.push('--glob', globPattern);
    }
    args.push('-e', query, '--', root);

    const proc = spawnSync('rg', args, { encoding: 'utf-8', timeout: 15000 });
    if (proc.error) throw proc.error;
    if (proc.status === 1) return [];
    if (proc.status !== 0) throw new Error(proc.stderr?.trim() || 'ripgrep failed.');
    const stdout = proc.stdout || '';
    const lines = stdout.split('\n').filter(l => l.trim() !== '');
    const results: SearchResult[] = [];

    for (const line of lines) {
      // format: path:line_no:content
      const firstColon = line.indexOf(':');
      if (firstColon === -1) continue;
      const secondColon = line.indexOf(':', firstColon + 1);
      if (secondColon === -1) continue;

      const pathPart = line.substring(0, firstColon);
      if (isProtectedSkillPath(path.isAbsolute(pathPart) ? pathPart : path.resolve(root, pathPart))) continue;
      const lineNo = parseInt(line.substring(firstColon + 1, secondColon), 10);
      const content = line.substring(secondColon + 1);

      const relPath = path.isAbsolute(pathPart) ? path.relative(root, pathPart) : pathPart;

      results.push({
        path: relPath.replace(/\\/g, '/'),
        line: lineNo,
        content: content.trim().slice(0, 200),
        matchType: 'text'
      });

      if (results.length >= maxResults) {
        break;
      }
    }

    return results;
  }
}

export async function getBestSearchAdapter(): Promise<SearchAdapter> {
  const rg = new RipgrepAdapter();
  if (await rg.isAvailable()) {
    return rg;
  }
  return new BasicGrepAdapter();
}
