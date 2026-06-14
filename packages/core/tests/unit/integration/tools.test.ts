import { describe, expect, it } from 'vitest';
import { getAgentTools } from '../../../src/agent/graph/builder.js';
import {
  applyRolePolicy,
  createSubagentConfig,
  inferRoleFromMode,
} from '../../../src/agent/roles.js';
import type { AgentRuntime } from '../../../src/types/agent_runtime.js';
import type { AgentConfig } from '../../../src/types/core.js';

function runtime(config: Partial<AgentConfig> = {}): AgentRuntime {
  return {
    config: applyRolePolicy('integration', { agentMode: 'cowork', ...config } as AgentConfig),
    role: 'integration',
    agentMode: 'cowork',
    extraTools: [{ name: 'plugin_host_shell' }],
    mcpTools: [{ name: 'mcp_mail_read' }],
  } as unknown as AgentRuntime;
}
const names = (agent: AgentRuntime) => getAgentTools(agent).map((tool) => tool.name);

describe('Integration tool composition', () => {
  it('combines actual connector tools with the host baseline without injecting plugin or raw dispatcher access', () => {
    const tools = names(runtime());
    expect(inferRoleFromMode('cowork')).toBe('cowork');
    expect(tools).toEqual(
      expect.arrayContaining([
        'mcp_mail_read',
        'read_file',
        'write_file',
        'spawn_subagent',
        'run_shell',
      ])
    );
    for (const forbidden of [
      'plugin_host_shell',
      'mcp_call',
      'run_skill_script',
      'delegate_to_coding',
    ])
      expect(tools).not.toContain(forbidden);
  });
  it('retains user restrictions when connector tool lists change', () => {
    const agent = runtime({
      allowedTools: ['read_file', 'mcp_mail_read'],
      disallowedTools: ['run_shell'],
    });
    expect(names(agent)).toEqual(expect.arrayContaining(['read_file', 'mcp_mail_read']));
    agent.mcpTools.push({ name: 'mcp_crm_write' } as AgentRuntime['mcpTools'][number]);
    expect(names(agent)).not.toContain('mcp_crm_write');
    expect(names(agent)).not.toContain('run_shell');
  });
  it('keeps parent scope and denies on domain helpers while removing recursive delegation', () => {
    const parent = runtime({
      connectedDirs: ['/approved-file.pdf'],
      disallowedTools: ['run_shell', 'mcp_mail_read'],
    });
    const childConfig = createSubagentConfig(parent.config, 'email');
    const child = { ...parent, config: childConfig, role: 'email' } as AgentRuntime;
    expect(childConfig.agentMode).toBe('cowork');
    expect(childConfig.connectedDirs).toEqual(['/approved-file.pdf']);
    expect(childConfig.persistHistory).toBe(false);
    for (const forbidden of ['run_shell', 'mcp_mail_read', 'spawn_subagent'])
      expect(names(child)).not.toContain(forbidden);
  });
  it('does not widen the existing dedicated Finance or DataHub tool sets', () => {
    for (const role of ['finance', 'datahub'] as const) {
      const agent = runtime();
      agent.role = role;
      agent.agentMode = role;
      agent.config = applyRolePolicy(role, { ...agent.config, role, agentMode: role });
      expect(names(agent)).not.toContain('mcp_mail_read');
      expect(names(agent)).not.toContain('plugin_host_shell');
    }
  });
});

describe('Cowork connected-app workflows', () => {
  it('keeps document, skill and VM tools alongside connectors without exposing host shell or raw MCP dispatch', () => {
    const agent = runtime();
    agent.role = 'cowork';
    agent.agentMode = 'cowork';
    agent.config = applyRolePolicy('cowork', { agentMode: 'cowork' } as AgentConfig);
    const tools = names(agent);
    expect(tools).toEqual(
      expect.arrayContaining([
        'mcp_mail_read',
        'create_document',
        'use_skill',
        'sandboxed_run',
        'spawn_subagent',
      ])
    );
    expect(tools).not.toContain('run_shell');
    expect(tools).not.toContain('git_push');
    expect(tools).not.toContain('mcp_call');
    expect(agent.config.appendSystemPrompt).toContain('Connected apps are part of Cowork');
  });
  it('applies Cowork connector restrictions to domain helpers and extension reloads', () => {
    const parent = runtime();
    parent.role = 'cowork';
    parent.agentMode = 'cowork';
    parent.config = applyRolePolicy('cowork', {
      agentMode: 'cowork',
      disallowedTools: ['mcp_mail_read'],
    } as AgentConfig);
    expect(names(parent)).not.toContain('mcp_mail_read');
    const child = {
      ...parent,
      role: 'calendar',
      config: createSubagentConfig(parent.config, 'calendar'),
    } as AgentRuntime;
    for (const blocked of ['mcp_mail_read', 'run_shell', 'git_push', 'spawn_subagent'])
      expect(names(child)).not.toContain(blocked);
  });
});
