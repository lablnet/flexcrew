import { describe, expect, it } from 'vitest';
import { diffCommand, parseGitStatus, revertCommand, shellQuote, summarizeTestOutput } from './gitStatus.js';

describe('parseGitStatus', () => {
  it('reads modified, added, deleted, renamed and untracked files', () => {
    const changes = parseGitStatus(' M src/a.ts\nA  b.ts\n D c.ts\nR  old.ts -> new.ts\n?? "d e.ts"\n');
    expect(changes.map((c) => [c.path, c.label])).toEqual([
      ['src/a.ts', 'Modified'], ['b.ts', 'Added'], ['c.ts', 'Deleted'], ['new.ts', 'Renamed'], ['d e.ts', 'Untracked'],
    ]);
  });
});

describe('revert and diff commands', () => {
  it('quotes paths so a name cannot add commands', () => {
    const [change] = parseGitStatus(" M it's; rm -rf x.ts");
    expect(revertCommand(change!)).toBe(`git checkout HEAD -- 'it'\\''s; rm -rf x.ts'`);
    expect(shellQuote("a'b")).toBe(`'a'\\''b'`);
  });
  it('removes new files instead of checking them out', () => {
    const [untracked, added] = parseGitStatus('?? n.ts\nA  m.ts');
    expect(revertCommand(untracked!)).toBe("rm -rf -- 'n.ts'");
    expect(revertCommand(added!)).toContain("git rm -rf -q --cached -- 'm.ts'");
    expect(diffCommand(untracked!)).toContain('--no-index');
  });
});

describe('summarizeTestOutput', () => {
  it('finds the last result line', () => {
    expect(summarizeTestOutput('x\n Tests  18 passed (18)\n Duration 1s')).toBe('Tests  18 passed (18)');
    expect(summarizeTestOutput('nothing useful')).toBeNull();
  });
});
