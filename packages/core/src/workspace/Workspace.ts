import * as nodePathModule from 'path';
import { nodeIo, type IoDirent, type PathApi, type WorkspaceIo } from './workspaceIo.js';
import { minimatch } from 'minimatch';
import { isProtectedSkillPath } from '../services/skills/SkillProtection.js';
import { createSkillRegistry } from '../services/skills/SkillRegistry.js';
import { unifiedDiff } from '../utils/diff.js';
import { privacyConfiguration } from '../services/privacy/runtime.js';
import { privateSettingsRoot } from '../services/privacy/settingsProtection.js';

export class Workspace {
  root: string;
  respectGitignore: boolean;
  ignorePatterns: Set<string>;
  negatePatterns: Set<string>;
  /** Extra folders Cowork may access (absolute paths). */
  connectedDirs: string[];
  /** The disk this workspace reads and writes: this computer's, or a remote machine's. */
  readonly io: WorkspaceIo;
  /** Path rules matching `io` (`path.posix` for a remote Linux or macOS machine). */
  readonly path: PathApi;
  /** True when the folder is on another machine. */
  readonly remote: boolean;

  constructor(
    root: string,
    respectGitignore: boolean = true,
    extraIgnores?: string[],
    connectedDirs?: string[],
    io: WorkspaceIo = nodeIo
  ) {
    this.io = io;
    this.remote = io !== nodeIo;
    this.path = io.pathStyle === 'posix' ? nodePathModule.posix : nodePathModule;
    const path = this.path;
    this.root = path.resolve(root);
    // Private skill folders are a local concept; a remote folder has none.
    if (!this.remote) createSkillRegistry(this.root); // Register private package roots before any file access.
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
    const gitignorePath = this.path.join(this.root, '.gitignore');
    if (this.io.existsSync(gitignorePath)) {
      try {
        const content = this.io.readFileSync(gitignorePath);
        const lines = content.split(/\r?\n/);
        for (let line of lines) {
          line = line.trim();
          if (line && !line.startsWith('#')) {
            const isNegated = line.startsWith('!');
            const patternLine = isNegated ? line.slice(1) : line;

            // A leading slash is relative to this workspace, not a basename at every depth.
            if (patternLine.startsWith('/')) {
              const patterns = isNegated ? this.negatePatterns : this.ignorePatterns;
              const clean = patternLine.endsWith('/') ? patternLine.slice(0, -1) : patternLine;
              if (clean.length <= 1) continue;
              patterns.add(clean);
              patterns.add(clean + '/**');
              continue;
            }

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
    const abs = this.path.isAbsolute(absoluteOrRelativePath)
      ? this.path.resolve(absoluteOrRelativePath)
      : this.path.resolve(this.root, absoluteOrRelativePath);

    let physical: string;
    try {
      physical = this.canonicalPath(abs);
    } catch {
      return false;
    }
    if (!this.remote && privacyConfiguration().privateMode) {
      const settings = this.canonicalPath(privateSettingsRoot());
      const fold = process.platform === 'darwin' || process.platform === 'win32';
      const p = fold ? physical.toLowerCase() : physical;
      const s = fold ? settings.toLowerCase() : settings;
      const sParent = fold ? this.path.dirname(settings).toLowerCase() : this.path.dirname(settings);
      if (p === s || p.startsWith(s + this.path.sep) || p === sParent) return false;
    }
    return [this.root, ...this.connectedDirs].some((dir) => {
      const base = this.canonicalPath(dir);
      return (
        (abs === dir || abs.startsWith(dir + this.path.sep)) &&
        (physical === base || physical.startsWith(base + this.path.sep))
      );
    });
  }

  /** Resolve existing ancestors too, so writes through directory symlinks cannot escape scope. */
  canonicalPath(filename: string): string {
    try {
      return this.io.realpathSync(filename);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const parent = this.path.dirname(filename);
      return parent === filename
        ? filename
        : this.path.join(this.canonicalPath(parent), this.path.basename(filename));
    }
  }

  addConnectedDir(dir: string): void {
    const resolved = this.path.resolve(dir);
    if (!this.connectedDirs.includes(resolved)) {
      this.connectedDirs.push(resolved);
    }
  }

  isIgnored(absoluteOrRelativePath: string): boolean {
    if (isProtectedSkillPath(this.resolve(absoluteOrRelativePath))) return true;
    let relStr: string;
    const abs = this.path.isAbsolute(absoluteOrRelativePath)
      ? this.path.resolve(absoluteOrRelativePath)
      : this.path.resolve(this.root, absoluteOrRelativePath);

    if (!this.isInScope(abs)) {
      return true;
    }

    if (this.path.isAbsolute(absoluteOrRelativePath)) {
      try {
        relStr = this.path.relative(this.root, absoluteOrRelativePath);
        if (relStr.startsWith('..')) {
          for (const dir of this.connectedDirs) {
            if (abs.startsWith(dir + this.path.sep) || abs === dir) {
              relStr = this.path.relative(dir, abs);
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

    if (relStr.startsWith('..') || this.path.isAbsolute(relStr)) {
      return true;
    }

    if (this.matchesIgnore(relStr)) return true;

    // Also check canonical target so an in-workspace symlink cannot bypass .gitignore / .env rules.
    try {
      const physical = this.canonicalPath(abs);
      if (physical !== abs) {
        const canonicalRoot = this.canonicalPath(this.root);
        let canonicalRel = this.path.relative(canonicalRoot, physical);
        if (canonicalRel.startsWith('..')) {
          for (const dir of this.connectedDirs) {
            const cDir = this.canonicalPath(dir);
            if (physical === cDir || physical.startsWith(cDir + this.path.sep)) {
              canonicalRel = this.path.relative(cDir, physical);
              break;
            }
          }
        }
        if (canonicalRel.startsWith('..') || this.path.isAbsolute(canonicalRel) || this.matchesIgnore(canonicalRel)) {
          return true;
        }
      }
    } catch {
      return true;
    }

    return false;
  }

  /** Whether a path relative to the root is ignored by the default, `.gitignore` and extra patterns. */
  private matchesIgnore(relativePath: string): boolean {
    // Normalize slashes to forward slashes for matching
    const relStr = relativePath.replace(/\\/g, '/');
    const name = this.path.basename(relStr);

    for (const pattern of this.negatePatterns) {
      if (pattern.startsWith('/')) {
        if (minimatch(relStr, pattern.slice(1), { dot: true })) return false;
        continue;
      }
      if (minimatch(relStr, pattern, { dot: true }) || minimatch(name, pattern, { dot: true })) {
        return false;
      }
    }

    for (const pattern of this.ignorePatterns) {
      if (pattern.startsWith('/')) {
        if (minimatch(relStr, pattern.slice(1), { dot: true })) return true;
        continue;
      }
      // Direct minimatch or name match
      if (minimatch(relStr, pattern, { dot: true }) || minimatch(name, pattern, { dot: true })) {
        return true;
      }
    }

    return false;
  }

  listFiles(relativeTo?: string, includeHidden: boolean = false, maxDepth?: number): string[] {
    const startDir = relativeTo ? this.path.resolve(this.root, relativeTo) : this.root;
    if (this.isIgnored(startDir)) return [];
    if (!this.io.existsSync(startDir) || !this.io.statSync(startDir).isDirectory()) {
      return [];
    }

    const results: string[] = [];

    // A remote machine lists the whole tree in one command; its symlinks are not followed, so
    // only the ignore patterns need checking here.
    const bulk = this.io.listTree?.(startDir, maxDepth);
    if (bulk) {
      for (const fullPath of bulk) {
        const relPath = this.path.relative(this.root, fullPath);
        if (this.matchesIgnore(relPath)) continue;
        if (!includeHidden && relPath.split('/').some(part => part.startsWith('.'))) continue;
        results.push(relPath);
      }
      results.sort();
      return results;
    }

    const walk = (dir: string, currentDepth: number) => {
      if (maxDepth !== undefined && currentDepth > maxDepth) {
        return;
      }

      let entries: IoDirent[] = [];
      try {
        entries = this.io.readdirSync(dir);
      } catch (e) {
        return; // Ignore permission errors
      }

      for (const entry of entries) {
        const fullPath = this.path.join(dir, entry.name);
        const relPath = this.path.relative(this.root, fullPath);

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
    const lines: string[] = [this.path.basename(this.root) + '/'];

    const walk = (dir: string, depth: number) => {
      if (depth > maxDepth) {
        return;
      }

      let entries: IoDirent[] = [];
      try {
        entries = this.io.readdirSync(dir);
      } catch (e) {
        return;
      }

      // Filter and partition
      const dirs = entries
        .filter((e) => e.isDirectory() && !this.isIgnored(this.path.join(dir, e.name)))
        .map((e) => e.name)
        .sort();

      const files = entries
        .filter((e) => e.isFile() && !this.isIgnored(this.path.join(dir, e.name)))
        .map((e) => e.name)
        .sort();

      const indent = '  '.repeat(depth);

      for (const d of dirs) {
        lines.push(`${indent}├── ${d}/`);
        walk(this.path.join(dir, d), depth + 1);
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
    if (!this.io.existsSync(fullPath) || !this.io.statSync(fullPath).isFile()) {
      return `[ERROR] File not found: ${filePath}`;
    }

    if (this.isIgnored(fullPath)) {
      return `[ERROR] File is ignored (gitignore or default): ${filePath}`;
    }

    try {
      const content = this.io.readFileSync(fullPath);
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

    const rel = this.path.relative(this.root, fullPath).replace(/\\/g, '/');
    let original = '';
    const exists = this.io.existsSync(fullPath);
    if (exists && includeDiff) {
      try {
        original = this.io.readFileSync(fullPath);
      } catch (e) {
        // ignore read errors
      }
    }

    try {
      if (createDirs) {
        this.io.mkdirSync(this.path.dirname(fullPath));
      }
      this.io.writeFileSync(fullPath, content);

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
    if (!this.io.existsSync(fullPath)) {
      return `[ERROR] File not found for edit: ${filePath}`;
    }
    if (this.isIgnored(fullPath)) {
      return `[ERROR] Cannot edit ignored file: ${filePath}`;
    }

    let original: string;
    try {
      original = this.io.readFileSync(fullPath);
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
      this.io.writeFileSync(fullPath, newContent);
      const rel = this.path.relative(this.root, fullPath).replace(/\\/g, '/');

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
    const bulk = this.io.grep?.(this.root, query, fileGlob, maxResults * 4);
    if (bulk) {
      for (const hit of bulk) {
        const first = hit.indexOf(':');
        const rel = this.path.relative(this.root, hit.slice(0, first));
        // Like the local search, hidden files and ignored paths are left out.
        if (this.matchesIgnore(rel) || rel.split('/').some(part => part.startsWith('.'))) continue;
        const rest = hit.slice(first + 1);
        const colon = rest.indexOf(':');
        results.push(`${rel}:${rest.slice(0, colon)}: ${rest.slice(colon + 1).trim().slice(0, 120)}`);
        if (results.length >= maxResults) break;
      }
      return results;
    }
    const files = this.listFiles();
    const qLower = query.toLowerCase();

    for (const f of files) {
      const fileName = this.path.basename(f);
      if (fileGlob !== '*' && !minimatch(fileName, fileGlob, { dot: true })) {
        continue;
      }

      try {
        const fullPath = this.path.join(this.root, f);
        const content = this.io.readFileSync(fullPath);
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
    if (this.path.isAbsolute(filePath)) {
      return this.path.resolve(filePath);
    }
    return this.path.resolve(this.root, filePath);
  }

  relative(absolutePath: string): string {
    try {
      const rel = this.path.relative(this.root, absolutePath);
      return rel.replace(/\\/g, '/');
    } catch (e) {
      return absolutePath;
    }
  }
}
