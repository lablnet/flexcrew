import { describe, expect, it } from 'vitest';
import {
  DEFERRED_TOOL_LIMITS,
  deferredToolCatalog,
  describeLoadResult,
  loadDeferredTools,
  loadedDeferredTools,
  setDeferredTools,
  shouldDeferTools,
} from '../../../src/services/tools/deferredTools.js';

const tool = (name: string, description = `Does ${name}. More detail that is not needed.`) => ({ name, description });

describe('shouldDeferTools', () => {
  it('defers many tools, or few very large ones, and nothing when turned off or when there are none', () => {
    expect(shouldDeferTools({ enabled: true, discovered: DEFERRED_TOOL_LIMITS.minTools, tokens: 10 })).toBe(true);
    expect(shouldDeferTools({ enabled: true, discovered: DEFERRED_TOOL_LIMITS.minTools - 1, tokens: 10 })).toBe(false);
    expect(shouldDeferTools({ enabled: true, discovered: 2, tokens: DEFERRED_TOOL_LIMITS.minTokens })).toBe(true);
    expect(shouldDeferTools({ enabled: false, discovered: 100, tokens: 100_000 })).toBe(false);
    expect(shouldDeferTools({ enabled: true, discovered: 0, tokens: 0 })).toBe(false);
  });
});

describe('deferredToolCatalog', () => {
  it('lists each tool by name with the first sentence of its description, sorted', () => {
    const catalog = deferredToolCatalog([tool('slack_send'), tool('github_search', 'Search issues and pull requests! Then more.'), tool('bare', '')]);
    expect(catalog).toContain('call load_tools with its exact name first');
    expect(catalog.split('\n').slice(2)).toEqual(['- bare', '- github_search: Search issues and pull requests!', '- slack_send: Does slack_send.']);
  });

  it('cuts a long description to one line and is empty without tools', () => {
    const line = deferredToolCatalog([tool('long', 'x'.repeat(1000))]).split('\n').at(-1)!;
    expect(line.length).toBeLessThanOrEqual('- long: '.length + DEFERRED_TOOL_LIMITS.catalogLineChars);
    expect(deferredToolCatalog([])).toBe('');
  });
});

describe('loading deferred tools', () => {
  it('loads only the agent\'s own deferred tools, once', () => {
    const agent = {};
    setDeferredTools(agent, [tool('slack_send'), tool('github_search')]);
    expect(loadedDeferredTools(agent)).toEqual([]);

    const first = loadDeferredTools(agent, ['slack_send', 'run_shell', ' github_search ', 'slack_send']);
    expect(first).toMatchObject({ loaded: ['slack_send', 'github_search'], alreadyLoaded: [], unknown: ['run_shell'] });
    expect(loadedDeferredTools(agent)).toEqual(['github_search', 'slack_send']);
    expect(loadDeferredTools(agent, ['slack_send'])).toMatchObject({ loaded: [], alreadyLoaded: ['slack_send'] });

    // Another agent has nothing deferred: the same name is unknown to it.
    expect(loadDeferredTools({}, ['slack_send']).unknown).toEqual(['slack_send']);
  });

  it('suggests the nearest names for a near miss', () => {
    const agent = {};
    setDeferredTools(agent, [tool('mcp__github__search_issues'), tool('mcp__slack__send')]);
    expect(loadDeferredTools(agent, ['search_issues']).suggestions).toEqual(['mcp__github__search_issues']);
  });

  it('keeps tools loaded across a rebuild while they still exist, and drops ones that are gone', () => {
    const agent = {};
    setDeferredTools(agent, [tool('a'), tool('b')]);
    loadDeferredTools(agent, ['a', 'b']);
    setDeferredTools(agent, [tool('a'), tool('c')]);
    expect(loadedDeferredTools(agent)).toEqual(['a']);
    setDeferredTools(agent, []);
    expect(loadedDeferredTools(agent)).toEqual([]);
  });

  it('bounds how many names one call may load', () => {
    const agent = {};
    const many = Array.from({ length: DEFERRED_TOOL_LIMITS.namesPerCall + 5 }, (_, index) => tool(`t${index}`));
    setDeferredTools(agent, many);
    expect(loadDeferredTools(agent, many.map((entry) => entry.name)).loaded).toHaveLength(DEFERRED_TOOL_LIMITS.namesPerCall);
  });

  it('tells the model what happened', () => {
    expect(describeLoadResult({ loaded: ['a'], alreadyLoaded: ['b'], unknown: ['c'], suggestions: ['cc'] })).toBe(
      '[OK] Loaded: a. Call them from your next step.\nAlready loaded: b.\n[ERROR] Not a tool you can load: c. Use the exact names from "Tools you can load". Did you mean: cc?'
    );
    expect(describeLoadResult({ loaded: [], alreadyLoaded: [], unknown: [], suggestions: [] })).toMatch(/^\[ERROR\]/);
  });
});

describe('small context windows', () => {
  it('defer built-in tools once the schemas take a quarter of the window', async () => {
    const { shouldDeferBuiltins, ESSENTIAL_TOOL_NAMES } = await import('../../../src/services/tools/deferredTools.js');
    expect(shouldDeferBuiltins({ enabled: true, contextWindow: 32_768, tokens: 23_244 })).toBe(true);
    expect(shouldDeferBuiltins({ enabled: true, contextWindow: 128_000, tokens: 23_244 })).toBe(false);
    expect(shouldDeferBuiltins({ enabled: false, contextWindow: 32_768, tokens: 23_244 })).toBe(false);
    expect(ESSENTIAL_TOOL_NAMES.has('read_file')).toBe(true);
    expect(ESSENTIAL_TOOL_NAMES.has('load_tools')).toBe(false);
  });

  it('only names tools that exist, so a rename cannot silently defer an essential tool', async () => {
    const { ESSENTIAL_TOOL_NAMES } = await import('../../../src/services/tools/deferredTools.js');
    const { getAllTools } = await import('../../../src/tools/registry.js');
    const known = new Set(getAllTools().map(tool => tool.name));
    expect([...ESSENTIAL_TOOL_NAMES].filter(name => !known.has(name))).toEqual([]);
  }, 30_000); // Loads every tool module the first time: slow on a cold Windows run.
});
