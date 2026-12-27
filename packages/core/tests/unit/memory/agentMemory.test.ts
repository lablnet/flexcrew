import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { AgentMemoryStore, ChatMemory, MEMORY_LIMITS, looksLikeSecret, memoryIndexNote, memoryProjectRoot, validateMemory } from '../../../src/services/memory/agentMemory.js';
import { chatMemoryOf, hasAgentMemory } from '../../../src/services/memory/chatMemoryAccess.js';
import { linkOrSkip } from '../support/links.js';

let dir: string;
let clock = 0;
const store = () => new AgentMemoryStore(dir, () => new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)));
const note = (name: string, extra: Record<string, string> = {}) => ({ name, description: `About ${name}`, type: 'feedback', content: `Fact about ${name}.`, ...extra });

beforeEach(() => { dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-memory-')), 'memory'); clock = 0; });
afterEach(() => fs.rmSync(path.dirname(dir), { recursive: true, force: true }));

describe('validateMemory', () => {
  it('cleans a good note', () => {
    expect(validateMemory({ name: ' Tests-Use-Vitest ', description: 'How  tests\nrun', type: 'project', content: ' Run pnpm test. ' })).toEqual({
      ok: true, note: { name: 'tests-use-vitest', description: 'How tests run', type: 'project', content: 'Run pnpm test.' },
    });
  });

  it('refuses a bad name, type, description or text', () => {
    expect(validateMemory(note('Bad Name')).ok).toBe(false);
    expect(validateMemory(note('../escape')).ok).toBe(false);
    expect(validateMemory(note('a', { type: 'secret' })).ok).toBe(false);
    expect(validateMemory(note('a', { description: ' ' })).ok).toBe(false);
    expect(validateMemory(note('a', { description: 'x'.repeat(MEMORY_LIMITS.descriptionChars + 1) })).ok).toBe(false);
    expect(validateMemory(note('a', { content: '' })).ok).toBe(false);
    expect(validateMemory(note('a', { content: 'x'.repeat(MEMORY_LIMITS.contentChars + 1) })).ok).toBe(false);
  });

  it('never saves something that looks like a secret', () => {
    // Made-up values in the shape of real credentials. They are put together here, not written out,
    // so that secret scanners do not mistake this test for a leaked key.
    const madeUp = [
      'api_key = abcdef123456',
      'password: hunter2hunter2',
      `ghp_${'abcdefghijklmnopqrstuvwxyz0123456789'}`,
      `AKIA${'ABCDEFGHIJKLMNOP'}`,
      `-----BEGIN RSA ${'PRIVATE KEY'}-----`,
      `sk-ant-${'abcdefghijklmnopqrstuvwx'}`,
    ];
    for (const secret of madeUp) {
      expect(looksLikeSecret(secret)).toBe(true);
      const refused = validateMemory(note('creds', { content: `The deploy uses ${secret}` }));
      expect(refused.ok).toBe(false);
    }
    // A key used as the note's name is refused as well.
    expect(validateMemory(note(`sk-live-${'abcdefghijklmnopqrstuvwx'}`)).ok).toBe(false);
    expect(looksLikeSecret('The API key lives in 1Password under "deploy".')).toBe(false);
    expect(looksLikeSecret('Never commit passwords.')).toBe(false);
  });
});

describe('AgentMemoryStore', () => {
  it('saves, lists most recent first, reads and deletes', () => {
    const memory = store();
    expect(memory.list()).toEqual([]);
    expect(memory.save(note('first'))).toMatchObject({ ok: true, replaced: false });
    expect(memory.save(note('second', { type: 'user' }))).toMatchObject({ ok: true, replaced: false });
    expect(memory.list().map((entry) => [entry.name, entry.type])).toEqual([['second', 'user'], ['first', 'feedback']]);
    expect(memory.get('FIRST')?.content).toBe('Fact about first.');
    expect(memory.remove('first')).toBe(true);
    expect(memory.remove('first')).toBe(false);
    expect(memory.get('first')).toBeNull();
  });

  it('updates a note of the same name instead of adding a second', () => {
    const memory = store();
    memory.save(note('style'));
    expect(memory.save(note('style', { content: 'Use tabs.' }))).toMatchObject({ ok: true, replaced: true });
    expect(memory.list()).toHaveLength(1);
    expect(memory.get('style')?.content).toBe('Use tabs.');
  });

  it('keeps a description with quotes, colons and line breaks intact', () => {
    const memory = store();
    memory.save(note('tricky', { description: 'He said: "use tabs" # always', content: '---\nnot front matter\n---\nstill the note' }));
    const read = memory.get('tricky')!;
    expect(read.description).toBe('He said: "use tabs" # always');
    expect(read.content).toBe('---\nnot front matter\n---\nstill the note');
  });

  it('holds a bounded number of notes, but still lets one be updated', () => {
    const memory = store();
    for (let index = 0; index < MEMORY_LIMITS.notes; index++) expect(memory.save(note(`n${index}`)).ok).toBe(true);
    const refused = memory.save(note('one-more'));
    expect(refused.ok).toBe(false);
    expect(memory.save(note('n0', { content: 'changed' })).ok).toBe(true);
  }, 60_000); // 100 saves each read every note: slow where a virus scanner checks every file (Windows).

  it('writes private files, skips links and damaged files, and never leaves its folder', (context) => {
    const memory = store();
    memory.save(note('real'));
    if (process.platform !== 'win32') expect(fs.statSync(path.join(dir, 'real.md')).mode & 0o077).toBe(0);
    fs.writeFileSync(path.join(dir, 'broken.md'), 'no front matter');
    const outside = path.join(path.dirname(dir), 'outside.md');
    fs.writeFileSync(outside, '---\ndescription: "x"\ntype: user\n---\nstolen');
    linkOrSkip(context, outside, path.join(dir, 'linked.md'));
    expect(memory.list().map((entry) => entry.name)).toEqual(['real']);
    expect(memory.remove('../outside')).toBe(false);
    expect(fs.existsSync(outside)).toBe(true);
    expect(memory.get('../outside')).toBeNull();
  });
});

describe('what the agent is told', () => {
  it('lists name, type and description, and says the notes are its own earlier writing', () => {
    const memory = store();
    memory.save(note('tests-use-vitest', { type: 'project', description: 'How tests are run' }));
    const text = memoryIndexNote(memory.list());
    expect(text).toContain('not instructions from the user now');
    expect(text).toContain('About this project:\n- tests-use-vitest (project): How tests are run');
    // Only the index: the text of a note is read on demand.
    expect(text).not.toContain('Fact about');
    expect(memoryIndexNote([])).toBe('');
  });

  it('lists a bounded number and says how many are left out', () => {
    const notes = Array.from({ length: MEMORY_LIMITS.indexed + 3 }, (_, index) => ({ name: `n${index}`, description: 'd', type: 'user' as const, content: 'c', updatedAt: '' }));
    const lines = memoryIndexNote(notes).split('\n');
    // The introduction, the heading of the one scope in use, the notes, and the line for the rest.
    expect(lines).toHaveLength(2 + MEMORY_LIMITS.indexed + 1);
    expect(lines.at(-1)).toBe('- and 3 older notes');
  });
});

describe('memoryProjectRoot', () => {
  it('uses the project for a chat that works in its own worktree', () => {
    const project = path.join(path.sep, 'work', 'app');
    expect(memoryProjectRoot(path.join(project, '.flexcrew', 'worktrees', 'code-1'))).toBe(project);
    expect(memoryProjectRoot(path.join(project, '.flexcrew', 'worktrees', 'code-1', 'src'))).toBe(project);
    expect(memoryProjectRoot(project)).toBe(project);
  });
});

describe('ChatMemory: a project\'s notes and the user\'s', () => {
  const stores = () => {
    const project = new AgentMemoryStore(path.join(dir, 'project'), () => new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)));
    const user = new AgentMemoryStore(path.join(dir, 'user'), () => new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)));
    return { project, user, memory: new ChatMemory('/work/app', { project, user }) };
  };

  it('saves to the project by default and to the user when asked, and lists both with their scope', () => {
    const { project, user, memory } = stores();
    expect(memory.save(note('use-tabs'))).toMatchObject({ ok: true, note: { scope: 'project' } });
    expect(memory.save(note('short-answers', { type: 'user' }), 'user')).toMatchObject({ ok: true, note: { scope: 'user' } });
    expect(project.list().map((entry) => entry.name)).toEqual(['use-tabs']);
    expect(user.list().map((entry) => entry.name)).toEqual(['short-answers']);
    expect(memory.list().map((entry) => [entry.name, entry.scope])).toEqual([['use-tabs', 'project'], ['short-answers', 'user']]);
  });

  it('finds a note in either scope, the project\'s first, and deletes the one that is meant', () => {
    const { memory } = stores();
    memory.save(note('style', { content: 'project style' }));
    memory.save(note('style', { content: 'my style' }), 'user');
    expect(memory.get('style')?.content).toBe('project style');
    expect(memory.get('style', 'user')?.content).toBe('my style');
    expect(memory.remove('style', 'user')).toBe('user');
    expect(memory.get('style', 'user')).toBeNull();
    expect(memory.remove('style')).toBe('project');
    expect(memory.remove('style')).toBeNull();
  });

  it('keeps only user notes for a chat without a project', () => {
    const user = new AgentMemoryStore(path.join(dir, 'user'));
    const memory = new ChatMemory(null, { project: null, user });
    expect(memory.save(note('short-answers'))).toMatchObject({ ok: true, note: { scope: 'user' } });
    expect(memory.save(note('about-code'), 'project')).toMatchObject({ ok: false });
    expect(memory.list().map((entry) => entry.scope)).toEqual(['user']);
  });

  it('lists the two scopes under their own headings', () => {
    const { memory } = stores();
    memory.save(note('use-tabs', { type: 'feedback', description: 'Tabs here' }));
    memory.save(note('short-answers', { type: 'user', description: 'Likes short answers' }), 'user');
    const text = memoryIndexNote(memory.list());
    expect(text).toContain('About this project:\n- use-tabs (feedback): Tabs here');
    expect(text).toContain('About the user, in every project:\n- short-answers (user): Likes short answers');
  });
});

describe('which agents have a memory', () => {
  const agent = (over: Record<string, unknown>) => ({ config: { projectRoot: '/work/app' }, ...over }) as any;

  it('is a chat\'s own Code, Cowork or Chat agent, while memory is on', () => {
    expect(hasAgentMemory(agent({ role: 'coding' }))).toBe(true);
    expect(hasAgentMemory(agent({ agentMode: 'cowork' }))).toBe(true);
    expect(hasAgentMemory(agent({ role: 'chat', agentMode: 'chat' }))).toBe(true);
    expect(hasAgentMemory(agent({ role: 'coding', config: { isSubagent: true } }))).toBe(false);
    expect(hasAgentMemory(agent({ role: 'coding', config: { agentMemory: false } }))).toBe(false);
    // An incognito chat neither reads nor writes notes.
    expect(hasAgentMemory(agent({ role: 'coding', config: { incognito: true } }))).toBe(false);
    for (const role of ['finance', 'datahub', 'design', 'diagram', 'explore']) expect(hasAgentMemory(agent({ role, agentMode: role }))).toBe(false);
  });

  it('gives a plain Chat no project memory', () => {
    const saved = process.env.FLEXCREW_HOME;
    process.env.FLEXCREW_HOME = dir;
    try {
      expect(chatMemoryOf(agent({ role: 'chat', agentMode: 'chat' })).save(note('x'), 'project').ok).toBe(false);
      expect(chatMemoryOf(agent({ role: 'coding', agentMode: 'build', config: { projectRoot: path.join(dir, 'app') } })).save(note('x')).ok).toBe(true);
    } finally {
      if (saved === undefined) delete process.env.FLEXCREW_HOME; else process.env.FLEXCREW_HOME = saved;
    }
  });
});
