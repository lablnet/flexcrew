import { describe, expect, it } from 'vitest';
import '../../../src/tools/registry.js';
import { getAgentTools } from '../../../src/agent/graph/builder.js';
import { applyRolePolicy } from '../../../src/agent/roles.js';
import { AGENT_MEMORY_TOOL_NAMES } from '../../../src/tools/memory/index.js';
import { INCOGNITO_BLOCKED_TOOLS, canStartIncognito } from '../../../src/services/session/incognito.js';

/** The tool names the open chat's Code agent gets, the way the graph builder computes them. */
function codeTools(config: Record<string, unknown> = {}): string[] {
  const merged = applyRolePolicy('coding', { model: 'openai:test', role: 'coding', agentMode: 'build', projectRoot: '/work/app', ...config } as any);
  const agent = { config: merged, role: 'coding', agentMode: 'build', sessionName: 'code-1', mcpTools: [], extraTools: [] } as any;
  return getAgentTools(agent).map(tool => tool.name);
}

describe('incognito chats', () => {
  it('are offered for conversations only', () => {
    expect(['chat', 'build', 'cowork'].every(mode => canStartIncognito(mode as any))).toBe(true);
    expect(['design', 'diagram', 'finance', 'datahub'].some(mode => canStartIncognito(mode as any))).toBe(false);
  });

  it('get no memory tools and nothing that passes their words to another chat', () => {
    const normal = codeTools();
    // The test means something only if a normal Code chat has these tools.
    for (const name of [...INCOGNITO_BLOCKED_TOOLS, ...AGENT_MEMORY_TOOL_NAMES]) expect(normal).toContain(name);
    const incognito = codeTools({ incognito: true });
    for (const name of [...INCOGNITO_BLOCKED_TOOLS, ...AGENT_MEMORY_TOOL_NAMES]) expect(incognito).not.toContain(name);
    // Reading other chats and suggesting a task (which only the user can start) stay.
    expect(incognito).toEqual(expect.arrayContaining(['list_sessions', 'read_session', 'suggest_task']));
  });
});
