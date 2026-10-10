import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const createSubagent = vi.hoisted(() => vi.fn());
vi.mock('../../../src/agent/factory.js', () => ({ createSubagent }));

// The registry is loaded first, as in the app: the tool and the graph builder import each other.
import '../../../src/tools/registry.js';
import { configureTools } from '../../../src/tools/registry.js';
import { spawnSubagentTool as tool } from '../../../src/tools/subagent/index.js';
import { withParentAgentContext } from '../../../src/agent/parentContext.js';
import { clearAllSubagents, getSubagentEntriesFor } from '../../../src/services/agent/subagentRegistry.js';
import { ROLE_POLICIES } from '../../../src/agent/roles.js';

let root: string;
let home: string;
const savedHome = process.env.FLEXCREW_HOME;

function parent(config: Record<string, unknown> = {}) {
  return { agent: { sessionName: 'code-1', config: { model: 'anthropic:claude-opus-5-5', ...config }, mcpTools: [] }, role: 'coding', agentMode: 'build' } as any;
}
const spawn = (args: Record<string, unknown>, context = parent()): Promise<string> => withParentAgentContext(context, () => (tool as any)._call(args));
const define = (dir: string, name: string, front: string, body = 'Be thorough.') => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.md`), `---\n${front}\n---\n${body}\n`);
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-project-'));
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-home-'));
  process.env.FLEXCREW_HOME = home;
  configureTools({ root, readFile: () => '[ERROR] none' } as any);
  clearAllSubagents();
  createSubagent.mockReset();
  createSubagent.mockImplementation(() => ({
    config: {},
    invoke: vi.fn(async () => undefined),
    getLastAiContent: () => 'custom report',
    context: { state: { messages: [] } },
    attachFileContent: vi.fn(),
  }));
});
afterEach(() => {
  if (savedHome === undefined) delete process.env.FLEXCREW_HOME; else process.env.FLEXCREW_HOME = savedHome;
  for (const dir of [root, home]) fs.rmSync(dir, { recursive: true, force: true });
});

describe('spawn_subagent with a custom specialist', () => {
  it('starts the base role with the definition\'s instructions, narrowed tools and model', async () => {
    define(path.join(root, '.flexcrew', 'agents'), 'sql-review', 'description: Reviews SQL.\nbase: review\ntools: read_file, run_shell\nmodel: anthropic:claude-haiku-5-5', 'Look for table locks.');
    const result = await spawn({ agent: 'sql-review', task: 'review migrations' }, parent({ offeredModels: ['anthropic:claude-haiku-5-5'] }));
    expect(result).toMatch(/^\[OK\] Specialist \(review\) finished\./);

    const [, role, , custom] = createSubagent.mock.calls[0];
    expect(role).toBe('review');
    expect(custom.prompt).toBe('Look for table locks.');
    expect(custom.model).toBe('anthropic:claude-haiku-5-5');
    // run_shell is not something the review role may use, so the definition cannot add it.
    expect(custom.tools).toEqual(['read_file']);
    expect(ROLE_POLICIES.review.allowedTools).not.toContain('run_shell');
    expect(getSubagentEntriesFor('code-1')[0]).toMatchObject({ role: 'review', label: 'sql-review' });
  });

  it('falls back to the chat\'s model, and says so, when Settings does not offer the definition\'s model', async () => {
    define(path.join(root, '.flexcrew', 'agents'), 'pricey', 'description: Wants a big model.\nmodel: openai:gpt-huge');
    const result = await spawn({ agent: 'pricey', task: 'think' }, parent({ offeredModels: ['anthropic:claude-opus-5-5'] }));
    expect(createSubagent.mock.calls[0][3].model).toBeUndefined();
    expect(result).toContain('[NOTE] The specialist "pricey" asks for the model openai:gpt-huge, which is not enabled in Settings');
  });

  it('refuses a name that is not defined and lists what is', async () => {
    define(path.join(home, 'agents'), 'docs', 'description: Writes docs.');
    const result = await spawn({ agent: 'nope', task: 'x' });
    expect(result).toMatch(/^\[ERROR\] No custom specialist is named "nope"\. Available: docs\./);
    expect(createSubagent).not.toHaveBeenCalled();
    expect(getSubagentEntriesFor('code-1')).toEqual([]);
  });

  it('does not read project definitions for a chat on another machine', async () => {
    define(path.join(root, '.flexcrew', 'agents'), 'local-only', 'description: Local.');
    expect(await spawn({ agent: 'local-only', task: 'x' }, parent({ remote: { machine: 'box' } }))).toMatch(/^\[ERROR\] No custom specialist/);
  });
});

describe('spawn_subagent and the search-specialist model', () => {
  it('runs explore with the setting\'s model and other roles with the chat\'s', async () => {
    const config = { exploreModel: 'anthropic:claude-haiku-5-5', offeredModels: ['anthropic:claude-haiku-5-5'] };
    await spawn({ role: 'explore', task: 'find' }, parent(config));
    await spawn({ role: 'review', task: 'audit' }, parent(config));
    expect(createSubagent.mock.calls.map((call) => [call[1], call[3].model])).toEqual([['explore', 'anthropic:claude-haiku-5-5'], ['review', undefined]]);
  });
});
