/**
 * What a custom specialist may use. Its `tools` become `AgentConfig.onlyTools`, a limit applied
 * after the role's and the user's own rules: it can take tools away and can never add one.
 */
import { describe, expect, it } from 'vitest';
import '../../../src/tools/registry.js';
import { getAgentTools } from '../../../src/agent/graph/builder.js';
import { applyRolePolicy, ROLE_POLICIES } from '../../../src/agent/roles.js';
import type { AgentRole } from '../../../src/types/agent.js';

/** The tool names an agent of this role ends up with, the way the graph builder computes them. */
function toolsOf(role: AgentRole, config: Record<string, unknown> = {}): string[] {
  const merged = applyRolePolicy(role, { model: 'openai:test', isSubagent: true, role, ...config } as any);
  const agent = { config: merged, role, agentMode: 'build', sessionName: 'sub-1', mcpTools: [], extraTools: [] } as any;
  return getAgentTools(agent).map((tool) => tool.name).sort();
}

describe('the tools of a custom specialist', () => {
  it('cannot add a tool its role does not allow', () => {
    expect(toolsOf('review')).not.toContain('run_shell');
    expect(toolsOf('review', { onlyTools: ['read_file', 'run_shell'] })).toEqual(['read_file']);
  });

  it('cannot add a tool the user\'s "Allowed tools" setting leaves out, for a role without a list of its own', () => {
    expect(ROLE_POLICIES.coding.allowedTools).toBeUndefined();
    expect(toolsOf('coding', { allowedTools: ['read_file'], onlyTools: ['run_shell'] })).toEqual([]);
    expect(toolsOf('coding', { allowedTools: ['read_file', 'edit_file'], onlyTools: ['edit_file', 'run_shell'] })).toEqual(['edit_file']);
  });

  it('cannot bring back a tool the user blocked', () => {
    expect(toolsOf('coding', { disallowedTools: ['run_shell'], onlyTools: ['read_file', 'run_shell'] })).toEqual(['read_file']);
  });

  it('narrows a role without a list', () => {
    expect(toolsOf('coding', { onlyTools: ['read_file', 'text_search'] })).toEqual(['read_file', 'text_search']);
  });

  it('means no tools when the list is empty, and no further limit when it is absent', () => {
    expect(toolsOf('review', { onlyTools: [] })).toEqual([]);
    expect(toolsOf('review').length).toBeGreaterThan(3);
  });

  it('never gives a subagent the tools that start subagents', () => {
    expect(toolsOf('coding', { onlyTools: ['spawn_subagent', 'message_subagent', 'read_file'] })).toEqual(['read_file']);
  });
});
