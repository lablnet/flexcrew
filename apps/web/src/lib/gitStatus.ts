export interface GitChange { path: string; code: string; label: 'Added' | 'Modified' | 'Deleted' | 'Renamed' | 'Untracked' }

/** Quotes one argument for POSIX sh. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function labelFor(code: string): GitChange['label'] {
  if (code === '??') return 'Untracked';
  if (code.includes('R')) return 'Renamed';
  if (code.includes('D')) return 'Deleted';
  if (code.includes('A')) return 'Added';
  return 'Modified';
}

/** Parses `git status --porcelain` (paths with spaces are quoted by git; those quotes are removed). */
export function parseGitStatus(output: string): GitChange[] {
  const changes: GitChange[] = [];
  for (const line of output.split('\n')) {
    if (line.length < 4) continue;
    const code = line.slice(0, 2);
    let path = line.slice(3).trim();
    if (path.includes(' -> ')) path = path.split(' -> ').pop()!;
    if (path.startsWith('"') && path.endsWith('"')) path = path.slice(1, -1).replace(/\\"/g, '"');
    changes.push({ path, code, label: labelFor(code) });
  }
  return changes;
}

/** The command that puts one file back the way it was at the last commit (and removes a file that is new). */
export function revertCommand(change: GitChange): string {
  const path = shellQuote(change.path);
  if (change.label === 'Untracked') return `rm -rf -- ${path}`;
  if (change.label === 'Added') return `git rm -rf -q --cached -- ${path} && rm -rf -- ${path}`;
  return `git checkout HEAD -- ${path}`;
}

/** The command that shows one file's changes since the last commit. */
export function diffCommand(change: GitChange): string {
  const path = shellQuote(change.path);
  return change.label === 'Untracked' ? `git diff --no-index -- /dev/null ${path} || true` : `git diff HEAD -- ${path}`;
}

/** Pulls a one-line result such as "Tests 18 passed" or "2 failed, 10 passed" out of test output, if there is one. */
export function summarizeTestOutput(output: string): string | null {
  const lines = output.split('\n').map((line) => line.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]!;
    if (/\b\d+\s+(passed|failed|passing|failing|tests?)\b/i.test(line) || /^(Tests|Test Suites|Ran \d+ tests?)\b/.test(line)) return line.slice(0, 160);
  }
  return null;
}
