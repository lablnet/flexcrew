import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const createSubagent = vi.hoisted(() => vi.fn());
vi.mock('../../../src/agent/factory.js', () => ({ createSubagent }));

import '../../../src/tools/registry.js';
import { configureTools } from '../../../src/tools/registry.js';
import { messageSubagentTool, spawnSubagentTool } from '../../../src/tools/subagent/index.js';
import { withParentAgentContext } from '../../../src/agent/parentContext.js';
import { clearAllSubagents } from '../../../src/services/agent/subagentRegistry.js';
import { forgetSpecialists } from '../../../src/services/agent/subagentSessions.js';
import { createSpecialistWorktree, finishSpecialistWorktree, listSpecialistBranches, removeSpecialistBranch, specialistWorktreeRefusal } from '../../../src/services/worktree/specialistWorktree.js';

let repo: string;
const run = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

beforeEach(() => {
  repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'specialist-worktree-')));
  run(repo, 'init', '-q', '-b', 'main');
  run(repo, 'config', 'user.email', 'test@example.com');
  run(repo, 'config', 'user.name', 'Test');
  fs.writeFileSync(path.join(repo, 'app.ts'), 'export const version = 1;\n');
  run(repo, 'add', '-A');
  run(repo, 'commit', '-q', '-m', 'first');
});
afterEach(() => fs.rmSync(repo, { recursive: true, force: true }));

describe('a specialist\'s own worktree', () => {
  it('starts at the folder\'s commit on its own branch and leaves the folder alone', () => {
    fs.writeFileSync(path.join(repo, 'draft.txt'), 'not committed');
    const worktree = createSpecialistWorktree({ folder: repo, id: 'sub-1-abcde', title: 'Add login' });
    expect(worktree.branch).toBe('flexcrew/add-login-abcde');
    expect(worktree.path.startsWith(path.join(repo, '.flexcrew', 'worktrees'))).toBe(true);
    expect(fs.existsSync(path.join(worktree.path, 'app.ts'))).toBe(true);
    // The chat's uncommitted work is not copied in, and the chat's folder shows no new change.
    expect(fs.existsSync(path.join(worktree.path, 'draft.txt'))).toBe(false);
    expect(run(repo, 'status', '--porcelain')).toBe('?? draft.txt');
  });

  it('gives two specialists with the same name different branches', () => {
    const a = createSpecialistWorktree({ folder: repo, id: 'sub-1-aaaaa', title: 'Fix it' });
    const b = createSpecialistWorktree({ folder: repo, id: 'sub-2-bbbbb', title: 'Fix it' });
    expect(a.branch).not.toBe(b.branch);
    expect(a.path).not.toBe(b.path);
  });

  it('starts from the chat\'s own worktree commit when the chat works in one', () => {
    const chat = createSpecialistWorktree({ folder: repo, id: 'chat-tree', title: 'chat' });
    fs.writeFileSync(path.join(chat.path, 'only-here.ts'), 'x');
    run(chat.path, 'add', '-A');
    run(chat.path, 'commit', '-q', '-m', 'chat work');
    const specialist = createSpecialistWorktree({ folder: chat.path, id: 'sub-3-ccccc', title: 'Build on it' });
    expect(fs.existsSync(path.join(specialist.path, 'only-here.ts'))).toBe(true);
  });

  it('commits what the specialist left and reports the branch, without merging', () => {
    const worktree = createSpecialistWorktree({ folder: repo, id: 'sub-4-ddddd', title: 'Bump version' });
    fs.writeFileSync(path.join(worktree.path, 'app.ts'), 'export const version = 2;\n');
    fs.writeFileSync(path.join(worktree.path, 'new.ts'), 'export {};\n');
    const outcome = finishSpecialistWorktree(worktree, 'Bump version');
    expect(outcome.kept).toBe(true);
    expect(outcome.note).toContain(`Branch: ${worktree.branch} (1 commit)`);
    expect(outcome.note).toContain('Files changed: app.ts, new.ts');
    expect(outcome.note).toContain(`git merge ${worktree.branch}`);
    expect(run(repo, 'log', '--format=%s', worktree.branch, '-1')).toBe('Specialist: Bump version');
    // Nothing reached the chat's folder or branch.
    expect(fs.readFileSync(path.join(repo, 'app.ts'), 'utf8')).toBe('export const version = 1;\n');
    expect(run(repo, 'log', '--format=%s', 'main')).toBe('first');
    expect(run(worktree.path, 'status', '--porcelain')).toBe('');
  });

  it('keeps commits the specialist made itself', () => {
    const worktree = createSpecialistWorktree({ folder: repo, id: 'sub-5-eeeee', title: 'Own commit' });
    fs.writeFileSync(path.join(worktree.path, 'a.ts'), 'a');
    run(worktree.path, 'add', '-A');
    run(worktree.path, 'commit', '-q', '-m', 'by the specialist');
    const outcome = finishSpecialistWorktree(worktree, 'Own commit');
    expect(outcome.note).toContain('(1 commit)');
    expect(run(repo, 'log', '--format=%s', worktree.branch, '-1')).toBe('by the specialist');
  });

  it('removes a worktree nothing was changed in, with its branch', () => {
    const worktree = createSpecialistWorktree({ folder: repo, id: 'sub-6-fffff', title: 'Looked only' });
    const outcome = finishSpecialistWorktree(worktree, 'Looked only');
    expect(outcome.kept).toBe(false);
    expect(outcome.note).toContain('changed no files');
    expect(fs.existsSync(worktree.path)).toBe(false);
    expect(run(repo, 'branch', '--list', worktree.branch)).toBe('');
  });

  it('is refused for roles that change nothing, other machines and folders without Git', () => {
    expect(specialistWorktreeRefusal({ role: 'coding', folder: repo, remote: false })).toBeNull();
    expect(specialistWorktreeRefusal({ role: 'explore', folder: repo, remote: false })).toContain('Only a coding specialist');
    expect(specialistWorktreeRefusal({ role: 'coding', folder: repo, remote: true })).toContain('another machine');
    const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'no-git-'));
    expect(specialistWorktreeRefusal({ role: 'coding', folder: plain, remote: false })).toContain('not a Git repository');
    fs.rmSync(plain, { recursive: true, force: true });
  });
});

describe('specialist branches the user can clean up', () => {
  it('lists the worktrees specialists left, with what each holds, and not a chat\'s own worktree', () => {
    const kept = createSpecialistWorktree({ folder: repo, id: 'sub-7-ggggg', title: 'Kept work' });
    fs.writeFileSync(path.join(kept.path, 'kept.ts'), 'x');
    finishSpecialistWorktree(kept, 'Kept work');
    createSpecialistWorktree({ folder: repo, id: 'code-chat-1', title: 'A chat' });
    const branches = listSpecialistBranches(repo);
    expect(branches.map((branch) => branch.id)).toEqual(['sub-7-ggggg']);
    expect(branches[0]).toMatchObject({ branch: kept.branch, path: kept.path });
    expect(branches[0].work.unpushed).toHaveLength(1);
    expect(branches[0].work.uncommitted).toEqual([]);
  });

  it('removes one only after exactly the listed work was confirmed', () => {
    const worktree = createSpecialistWorktree({ folder: repo, id: 'sub-8-hhhhh', title: 'To remove' });
    fs.writeFileSync(path.join(worktree.path, 'gone.ts'), 'x');
    finishSpecialistWorktree(worktree, 'To remove');
    const asked = removeSpecialistBranch(repo, 'sub-8-hhhhh');
    expect(asked.status).toBe('needs-confirmation');
    expect(fs.existsSync(worktree.path)).toBe(true);
    // Agreeing to something else than what is there removes nothing.
    expect(removeSpecialistBranch(repo, 'sub-8-hhhhh', { uncommitted: [], unpushed: [] }).status).toBe('needs-confirmation');
    const work = (asked as { work: { uncommitted: string[]; unpushed: string[] } }).work;
    expect(removeSpecialistBranch(repo, 'sub-8-hhhhh', work)).toEqual({ status: 'removed' });
    expect(fs.existsSync(worktree.path)).toBe(false);
    expect(run(repo, 'branch', '--list', worktree.branch)).toBe('');
  });

  it('never removes a chat\'s worktree, and reports an unknown id as missing', () => {
    const chat = createSpecialistWorktree({ folder: repo, id: 'code-chat-2', title: 'A chat' });
    expect(removeSpecialistBranch(repo, 'code-chat-2')).toEqual({ status: 'missing' });
    expect(removeSpecialistBranch(repo, 'sub-nope')).toEqual({ status: 'missing' });
    expect(fs.existsSync(chat.path)).toBe(true);
  });

  it('is empty outside a Git repository', () => {
    const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'no-git-'));
    expect(listSpecialistBranches(plain)).toEqual([]);
    fs.rmSync(plain, { recursive: true, force: true });
  });
});

describe('spawn_subagent with isolation "worktree"', () => {
  function parent() {
    return { agent: { sessionName: 'code-1', config: { model: 'openai:test' }, mcpTools: [] }, role: 'coding', agentMode: 'build' } as any;
  }
  const spawn = (args: Record<string, unknown>): Promise<string> => withParentAgentContext(parent(), () => (spawnSubagentTool as any)._call(args));
  /** The folders the stub specialists were created in, and what each writes there when it runs. */
  let writes: Array<(folder: string) => void>;
  const folders: string[] = [];

  beforeEach(() => {
    clearAllSubagents();
    forgetSpecialists('code-1');
    folders.length = 0;
    writes = [];
    configureTools({ root: repo, readFile: () => '[ERROR] none' } as any);
    createSubagent.mockReset();
    createSubagent.mockImplementation((config: { projectRoot: string }) => {
      folders.push(config.projectRoot);
      return {
        config: {},
        invoke: vi.fn(async () => { writes.shift()?.(config.projectRoot); }),
        getLastAiContent: () => 'changed the file',
        context: { state: { messages: [] } },
        attachFileContent: vi.fn(),
      };
    });
  });

  it('runs two coding specialists in separate worktrees and returns a branch for each', async () => {
    writes = [(folder) => fs.writeFileSync(path.join(folder, 'a.ts'), 'a'), (folder) => fs.writeFileSync(path.join(folder, 'b.ts'), 'b')];
    const [first, second] = await Promise.all([
      spawn({ role: 'coding', label: 'Part A', task: 'write a', isolation: 'worktree' }),
      spawn({ role: 'coding', label: 'Part B', task: 'write b', isolation: 'worktree' }),
    ]);
    expect(folders).toHaveLength(2);
    expect(folders[0]).not.toBe(folders[1]);
    expect(folders.every((folder) => folder !== repo && folder.includes(path.join('.flexcrew', 'worktrees')))).toBe(true);
    for (const result of [first, second]) {
      expect(result).toMatch(/^\[OK\] Specialist \(coding\) finished\./);
      expect(result).toContain('[WORKTREE] The specialist worked in its own worktree. Nothing was merged');
    }
    const branches = [first, second].map((result) => /Branch: (\S+)/.exec(result)![1]);
    expect(run(repo, 'diff', '--name-only', 'main', branches[0])).toBe('a.ts');
    expect(run(repo, 'diff', '--name-only', 'main', branches[1])).toBe('b.ts');
    expect(run(repo, 'status', '--porcelain')).toBe('');
    // The specialist is told where it works and what not to do.
    const brief = createSubagent.mock.results[0].value.invoke.mock.calls[0][0];
    expect(brief).toContain('You work in your own copy of the repository');
    expect(brief).toContain('Do not push, merge, switch branches');
  });

  it('refuses a read-only role and creates nothing', async () => {
    expect(await spawn({ role: 'review', task: 'audit', isolation: 'worktree' })).toMatch(/^\[ERROR\] Only a coding specialist/);
    expect(createSubagent).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(repo, '.flexcrew', 'worktrees'))).toBe(false);
  });

  it('cannot be asked a follow-up once its unchanged worktree was removed, and can when it kept work', async () => {
    const idOf = (text: string) => /sub-\d+-\w+/.exec(text)![0];
    const message = (args: Record<string, unknown>): Promise<string> => withParentAgentContext(parent(), () => (messageSubagentTool as any)._call(args));

    const idle = idOf(await spawn({ role: 'coding', label: 'Nothing', task: 'look', isolation: 'worktree' }));
    expect(await message({ id: idle, message: 'more?' })).toMatch(/^\[ERROR\] No specialist/);

    writes = [(folder) => fs.writeFileSync(path.join(folder, 'c.ts'), 'c'), (folder) => fs.writeFileSync(path.join(folder, 'd.ts'), 'd')];
    const worked = await spawn({ role: 'coding', label: 'Part C', task: 'write c', isolation: 'worktree' });
    const follow = await message({ id: idOf(worked), message: 'also write d' });
    // The follow-up's work is committed on the same branch.
    const branch = /Branch: (\S+)/.exec(follow)![1];
    expect(follow).toContain('(2 commits)');
    expect(run(repo, 'diff', '--name-only', 'main', branch).split('\n')).toEqual(['c.ts', 'd.ts']);
  });
});
