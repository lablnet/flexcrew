import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { WorktreeIndex } from '../../../src/services/worktree/worktreeIndex.js';

describe('WorktreeIndex', () => {
  let dir: string;
  let file: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-wti-')); file = path.join(dir, 'nested', 'worktrees.json'); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('remembers which chat uses which worktree, across instances', () => {
    const index = new WorktreeIndex(file);
    expect(index.get('code-1')).toBeNull();
    index.set('code-1', { repoRoot: '/repo', path: '/repo/.flexcrew/worktrees/code-1' });
    index.set('code-2', { repoRoot: '/other', path: '/other/.flexcrew/worktrees/code-2' });
    expect(new WorktreeIndex(file).get('code-1')).toEqual({ repoRoot: '/repo', path: '/repo/.flexcrew/worktrees/code-1' });
    expect(index.entries().map(e => e.sessionName).sort()).toEqual(['code-1', 'code-2']);
    index.remove('code-1');
    index.remove('never-there');
    expect(new WorktreeIndex(file).get('code-1')).toBeNull();
    expect(index.get('code-2')).not.toBeNull();
  });

  it('treats a corrupt file and malformed entries as no links', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{broken');
    expect(new WorktreeIndex(file).entries()).toEqual([]);
    // The broken file is kept beside the new one, not written over.
    const kept = fs.readdirSync(path.dirname(file)).filter(name => name.includes('.corrupt-'));
    expect(kept).toHaveLength(1);
    expect(fs.readFileSync(path.join(path.dirname(file), kept[0]!), 'utf8')).toBe('{broken');
    fs.writeFileSync(file, JSON.stringify({ ok: { repoRoot: '/r', path: '/r/w' }, relative: { repoRoot: 'r', path: 'w' }, half: { repoRoot: '/r' }, nope: 5, __proto__: { repoRoot: '/x', path: '/y' } }));
    const index = new WorktreeIndex(file);
    expect(index.entries()).toEqual([{ sessionName: 'ok', repoRoot: '/r', path: '/r/w' }]);
    expect(index.get('constructor')).toBeNull();
    fs.writeFileSync(file, '[]');
    expect(new WorktreeIndex(file).entries()).toEqual([]);
  });
});
