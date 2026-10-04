import { describe, expect, it } from 'vitest';
import { DELEGABLE_ROLES, MAX_PARALLEL_SUBAGENTS } from '../../../src/agent/delegableRoles.js';
import { ROLE_POLICIES, applyRolePolicy } from '../../../src/agent/roles.js';
import { getAllTools } from '../../../src/tools/registry.js';
import {
  SPAWN_SUBAGENT_TOOL_DESCRIPTION,
  SUBAGENT_DELEGATION_RULE,
} from '../../../src/prompts/tools/orchestration/spawnSubagent.js';

describe('subagent guidance', () => {
  it('describes every role the tool accepts', () => {
    for (const role of DELEGABLE_ROLES) expect(SPAWN_SUBAGENT_TOOL_DESCRIPTION).toContain(`\n- ${role}: `);
  });

  it('says when to delegate, when not to, and how to run several', () => {
    expect(SPAWN_SUBAGENT_TOOL_DESCRIPTION).toContain('When to use:');
    expect(SPAWN_SUBAGENT_TOOL_DESCRIPTION).toContain('When not to use:');
    expect(SPAWN_SUBAGENT_TOOL_DESCRIPTION).toContain('SAME message');
    expect(SPAWN_SUBAGENT_TOOL_DESCRIPTION).toContain(`${MAX_PARALLEL_SUBAGENTS} at once`);
  });

  it('puts the delegation rule into the Code and Cowork prompts only', () => {
    expect(ROLE_POLICIES.coding.appendSystemPrompt).toContain(SUBAGENT_DELEGATION_RULE);
    expect(ROLE_POLICIES.cowork.appendSystemPrompt).toContain(SUBAGENT_DELEGATION_RULE);
    expect(ROLE_POLICIES.chat.appendSystemPrompt).not.toContain('spawn_subagent');
  });
});

describe('explore role', () => {
  const tools = getAllTools(ROLE_POLICIES.explore.allowedTools, ROLE_POLICIES.explore.disallowedTools).map((tool) => tool.name);

  it('can find and read', () => {
    expect(tools).toEqual(expect.arrayContaining(['read_file', 'text_search', 'glob_find', 'list_files']));
  });

  it('cannot write, run commands, reach the network or delegate', () => {
    for (const name of ['edit_file', 'write_file', 'delete_path', 'run_shell', 'sandboxed_run', 'web_search', 'http_request', 'spawn_subagent', 'git_commit']) {
      expect(tools).not.toContain(name);
    }
  });

  it('gives read-only specialists enough rounds for a whole app', () => {
    for (const role of ['explore', 'review', 'research'] as const) {
      expect(applyRolePolicy(role, {} as any).role).toBe(role);
      expect(ROLE_POLICIES[role].maxToolCalls).toBeGreaterThanOrEqual(40);
    }
  });
});
