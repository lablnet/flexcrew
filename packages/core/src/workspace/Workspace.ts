import * as fs from 'fs';
import * as path from 'path';
import { minimatch } from 'minimatch';
import { isProtectedSkillPath } from '../services/skills/SkillProtection.js';
import { createSkillRegistry } from '../services/skills/SkillRegistry.js';
import { unifiedDiff } from '../utils/diff.js';

export class Workspace {
  root: string;
  respectGitignore: boolean;
  ignorePatterns: Set<string>;
  negatePatterns: Set<string>;
  /** Extra folders Cowork may access (absolute paths). */
  connectedDirs: string[];

  constructor(
    root: string,
    respectGitignore: boolean = true,
    extraIgnores?: string[],
    connectedDirs?: string[]
  ) {
    this.root = path.resolve(root);
    createSkillRegistry(this.root); // Register private package roots before any file access.
    this.connectedDirs = (connectedDirs ?? []).map((d) => path.resolve(d));
    this.respectGitignore = respectGitignore;
    this.ignorePatterns = new Set(extraIgnores || []);
    this.negatePatterns = new Set();

    // Sensible defaults
    const defaults = [
      '__pycache__',
      '**/__pycache__/**',
      '*.py[cod]',
      '.git',
      '.git/**',
      '.venv',
      '.venv/**',
      'node_modules',
      'node_modules/**',
      'dist',
      'dist/**',
      'build',
      'build/**',
      '*.egg-info',
      '.DS_Store',
      '*.pyc',
      '.env',
      '.env.local',
      '.idea',
      '.idea/**',
      '.vscode',
      '.vscode/**',
      '*.swp',
      '*.swo',
    ];
    for (const d of defaults) {
      this.ignorePatterns.add(d);
    }

    if (respectGitignore) {
      this.loadGitignore();
    }
  }

  private loadGitignore(): void {
    const gitignorePath = path.join(this.root, '.gitignore');
    if (fs.existsSync(gitignorePath)) {
      try {
        const content = fs.readFileSync(gitignorePath, { encoding: 'utf-8' });
        const lines = content.split(/\r?\n/);
        for (let line of lines) {
          line = line.trim();
          if (line && !line.startsWith('#')) {
            const isNegated = line.startsWith('!');
            const patternLine = isNegated ? line.slice(1) : line;

            // If it's a directory pattern like dir/, we should match both dir/ and dir/**
            if (patternLine.endsWith('/')) {
              const clean = patternLine.slice(0, -1);
              if (isNegated) {
                this.negatePatterns.add(clean);
                this.negatePatterns.add(clean + '/**');
                this.negatePatterns.add('**/' + clean + '/**');
              } else {
                this.ignorePatterns.add(clean);
                this.ignorePatterns.add(clean + '/**');
                this.ignorePatterns.add('**/' + clean + '/**');
              }
            } else {
              if (isNegated) {
                this.negatePatterns.add(patternLine);
                this.negatePatterns.add('**/' + patternLine);
                this.negatePatterns.add(patternLine + '/**');
              } else {
                this.ignorePatterns.add(patternLine);
                this.ignorePatterns.add('**/' + patternLine);
                this.ignorePatterns.add(patternLine + '/**');
              }
            }
          }
        }
      } catch (e) {
        // non-fatal
      }
    }
  }

  isInScope(absoluteOrRelativePath: string): boolean {
    const abs = path.isAbsolute(absoluteOrRelativePath)
      ? path.resolve(absoluteOrRelativePath)
      : path.resolve(this.root, absoluteOrRelativePath);

    const physical = this.canonicalPath(abs);
    return [this.root, ...this.connectedDirs].some((dir) => {
      const base = this.canonicalPath(dir);
      return (
        (abs === dir || abs.startsWith(dir + path.sep)) &&
        (physical === base || physical.startsWith(base + path.sep))
      );
    });
  }

  /** Resolve existing ancestors too, so writes through directory symlinks cannot escape scope. */
  canonicalPath(filename: string): string {
    try {
      return fs.realpathSync(filename);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const parent = path.dirname(filename);
      return parent === filename
        ? filename
        : path.join(this.canonicalPath(parent), path.basename(filename));
    }
  }

  addConnectedDir(dir: string): void {
    const resolved = path.resolve(dir);
    if (!this.connectedDirs.includes(resolved)) {
      this.connectedDirs.push(resolved);
    }
  }

  isIgnored(absoluteOrRelativePath: string): boolean {
    if (isProtectedSkillPath(this.resolve(absoluteOrRelativePath))) return true;
    let relStr: string;
    const abs = path.isAbsolute(absoluteOrRelativePath)
      ? path.resolve(absoluteOrRelativePath)
      : path.resolve(this.root, absoluteOrRelativePath);

    if (!this.isInScope(abs)) {
      return true;
    }

    if (path.isAbsolute(absoluteOrRelativePath)) {
      try {
        relStr = path.relative(this.root, absoluteOrRelativePath);
        if (relStr.startsWith('..')) {
          for (const dir of this.connectedDirs) {
            if (abs.startsWith(dir + path.sep) || abs === dir) {
              relStr = path.relative(dir, abs);
              break;
            }
          }
        }
      } catch {
        return true;
      }
    } else {
      relStr = absoluteOrRelativePath;
    }

    if (relStr.startsWith('..') || path.isAbsolute(relStr)) {
      return true;
    }

    // Normalize slashes to forward slashes for matching
    relStr = relStr.replace(/\\/g, '/');
    const name = path.basename(relStr);

    for (const pattern of this.negatePatterns) {
      if (minimatch(relStr, pattern, { dot: true }) || minimatch(name, pattern, { dot: true })) {
        return false;
      }
    }

    for (const pattern of this.ignorePatterns) {
      // Direct minimatch or name match
      if (minimatch(relStr, pattern, { dot: true }) || minimatch(name, pattern, { dot: true })) {
        return true;
      }
    }

    return false;
  }

  listFiles(relativeTo?: string, includeHidden: boolean = false, maxDepth?: number): string[] {
    const startDir = relativeTo ? path.resolve(this.root, relativeTo) : this.root;
    if (this.isIgnored(startDir)) return [];
    if (!fs.existsSync(startDir) || !fs.statSync(startDir).isDirectory()) {
      return [];
    }

    const results: string[] = [];

    const walk = (dir: string, currentDepth: number) => {
      if (maxDepth !== undefined && currentDepth > maxDepth) {
        return;
      }

      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch (e) {
        return; // Ignore permission errors
      }

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        const relPath = path.relative(this.root, fullPath);

        if (this.isIgnored(fullPath)) {
          continue;
        }

        if (!includeHidden && entry.name.startsWith('.')) {
          continue;
        }

        if (entry.isDirectory()) {
          walk(fullPath, currentDepth + 1);
        } else if (entry.isFile()) {
          results.push(relPath);
        }
      }
    };

    walk(startDir, 1);
    results.sort();
    return results;
  }

  tree(maxDepth: number = 3): string {
    const lines: string[] = [path.basename(this.root) + '/'];

    const walk = (dir: string, depth: number) => {
      if (depth > maxDepth) {
        return;
      }

      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch (e) {
        return;
      }

      // Filter and partition
      const dirs = entries
        .filter((e) => e.isDirectory() && !this.isIgnored(path.join(dir, e.name)))
        .map((e) => e.name)
        .sort();

      const files = entries
        .filter((e) => e.isFile() && !this.isIgnored(path.join(dir, e.name)))
        .map((e) => e.name)
        .sort();

      const indent = '  '.repeat(depth);

      for (const d of dirs) {
        lines.push(`${indent}├── ${d}/`);
        walk(path.join(dir, d), depth + 1);
      }

      const displayedFiles = files.slice(0, 20);
      for (const f of displayedFiles) {
        lines.push(`${indent}├── ${f}`);
      }

      if (files.length > 20) {
        lines.push(`${indent}└── ... (${files.length - 20} more)`);
      }
    };

    walk(this.root, 1);
    return lines.join('\n');
  }

  readFile(filePath: string, maxLines?: number): string {
    const fullPath = this.resolve(filePath);
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      return `[ERROR] File not found: ${filePath}`;
    }

    if (this.isIgnored(fullPath)) {
      return `[ERROR] File is ignored (gitignore or default): ${filePath}`;
    }

    try {
      const content = fs.readFileSync(fullPath, { encoding: 'utf-8' });
      if (maxLines !== undefined) {
        const lines = content.split('\n');
        if (lines.length > maxLines) {
          return (
            lines.slice(0, maxLines).join('\n') +
            `\n... [truncated, ${lines.length - maxLines} more lines]`
          );
        }
      }
      return content;
    } catch (e: any) {
      return `[ERROR] Could not read file: ${e.message || e}`;
    }
  }

  writeFile(filePath: string, content: string, createDirs: boolean = true, includeDiff = true): string {
    const fullPath = this.resolve(filePath);
    if (this.isIgnored(fullPath)) {
      return `[ERROR] Refusing to write to ignored path: ${filePath}`;
    }

    const rel = path.relative(this.root, fullPath).replace(/\\/g, '/');
    let original = '';
    const exists = fs.existsSync(fullPath);
    if (exists && includeDiff) {
      try {
        original = fs.readFileSync(fullPath, { encoding: 'utf-8' });
      } catch (e) {
        // ignore read errors
      }
    }

    try {
      if (createDirs) {
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      }
      fs.writeFileSync(fullPath, content, { encoding: 'utf-8' });

      if (!includeDiff) return `[OK] Wrote ${rel} (${content.length} chars)`;
      let diff = unifiedDiff(original, content, exists ? `a/${rel}` : '/dev/null', `b/${rel}`, 3);
      const diffLines = diff.split('\n');
      if (diffLines.length > 40) {
        diff = diffLines.slice(0, 40).join('\n') + '\n... (diff truncated)\n';
      }

      let result = `[OK] Wrote ${rel} (${content.length} chars)`;
      if (diff.trim()) {
        result += `\n\n\`\`\`diff\n${diff}\`\`\`\n`;
      }
      return result;
    } catch (e: any) {
      return `[ERROR] Failed to write: ${e.message || e}`;
    }
  }

  editFile(filePath: string, oldString: string, newString: string): string {
    const fullPath = this.resolve(filePath);
    if (!fs.existsSync(fullPath)) {
      return `[ERROR] File not found for edit: ${filePath}`;
    }
    if (this.isIgnored(fullPath)) {
      return `[ERROR] Cannot edit ignored file: ${filePath}`;
    }

    let original: string;
    try {
      original = fs.readFileSync(fullPath, { encoding: 'utf-8' });
    } catch (e: any) {
      return `[ERROR] Read failed: ${e.message || e}`;
    }

    if (!original.includes(oldString)) {
      return `[ERROR] old_string not found in file. Provide exact unique match.`;
    }

    // Replace first occurrence
    const index = original.indexOf(oldString);
    const newContent =
      original.slice(0, index) + newString + original.slice(index + oldString.length);

    if (newContent === original) {
      return '[ERROR] No change performed.';
    }

    try {
      fs.writeFileSync(fullPath, newContent, { encoding: 'utf-8' });
      const rel = path.relative(this.root, fullPath).replace(/\\/g, '/');

      // Generate a compact unified diff
      let diff = unifiedDiff(original, newContent, `a/${rel}`, `b/${rel}`, 3);
      const diffLines = diff.split('\n');
      if (diffLines.length > 40) {
        diff = diffLines.slice(0, 40).join('\n') + '\n... (diff truncated)\n';
      }

      let result = `[OK] Edited ${rel} (1 replacement)`;
      if (diff.trim()) {
        result += `\n\n\`\`\`diff\n${diff}\`\`\`\n`;
      }
      return result;
    } catch (e: any) {
      return `[ERROR] Write after edit failed: ${e.message || e}`;
    }
  }

  search(query: string, fileGlob: string = '*', maxResults: number = 50): string[] {
    const results: string[] = [];
    const files = this.listFiles();
    const qLower = query.toLowerCase();

    for (const f of files) {
      const fileName = path.basename(f);
      if (fileGlob !== '*' && !minimatch(fileName, fileGlob, { dot: true })) {
        continue;
      }

      try {
        const fullPath = path.join(this.root, f);
        const content = fs.readFileSync(fullPath, { encoding: 'utf-8' });
        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (line.toLowerCase().includes(qLower)) {
            const formattedLine = line.trim().slice(0, 120);
            results.push(`${f}:${i + 1}: ${formattedLine}`);
            if (results.length >= maxResults) {
              return results;
            }
          }
        }
      } catch (e) {
        // ignore read errors
      }
    }
    return results;
  }

  resolve(filePath: string): string {
    if (path.isAbsolute(filePath)) {
      return path.resolve(filePath);
    }
    return path.resolve(this.root, filePath);
  }

  relative(absolutePath: string): string {
    try {
      const rel = path.relative(this.root, absolutePath);
      return rel.replace(/\\/g, '/');
    } catch (e) {
      return absolutePath;
    }
  }
}
