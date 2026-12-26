import { describe, expect, it } from 'vitest';
import '../../../src/tools/registry.js';
import { getAgentTools } from '../../../src/agent/graph/builder.js';
import { applyRolePolicy } from '../../../src/agent/roles.js';
import { canResearch, researchNoteFor } from '../../../src/services/research/researchMode.js';

/** The research note a chat's own agent of this kind gets, with the tools the graph builder would give it. */
function noteFor(role: 'coding' | 'chat' | 'cowork', agentMode: string, config: Record<string, unknown> = {}): string {
  const merged = applyRolePolicy(role, { model: 'openai:test', role, agentMode, projectRoot: '/work/app', research: true, ...config } as any);
  const agent = { config: merged, role, agentMode, sessionName: 'c-1', mcpTools: [], extraTools: [] } as any;
  return researchNoteFor(agent, new Set(getAgentTools(agent).map(tool => tool.name)));
}

describe('research mode', () => {
  it('is offered in Chat, Code and Cowork only', () => {
    expect(['chat', 'build', 'cowork'].every(mode => canResearch(mode as any))).toBe(true);
    expect(['design', 'diagram', 'finance', 'datahub', undefined].some(mode => canResearch(mode as any))).toBe(false);
  });

  it('asks for a plan, many searches, read pages, checked claims and numbered citations with a Sources list', () => {
    const note = noteFor('coding', 'build');
    expect(note).toContain('RESEARCH IS ON');
    for (const part of ['short plan', 'web_search', 'read_url', 'second independent source', '[1]', '"Sources"', 'never invent a source']) expect(note).toContain(part);
  });

  it('sends research specialists in parallel where the agent can start them, and works alone in Chat', () => {
    expect(noteFor('coding', 'build')).toContain('spawn_subagent');
    const chat = noteFor('chat', 'chat');
    expect(chat).toContain('RESEARCH IS ON');
    expect(chat).not.toContain('spawn_subagent');
  });

  it('says nothing when off, for a subagent, for another kind of chat, or without web search', () => {
    expect(noteFor('coding', 'build', { research: false })).toBe('');
    expect(noteFor('coding', 'build', { isSubagent: true })).toBe('');
    expect(researchNoteFor({ agentMode: 'design', config: { research: true } }, new Set(['web_search']))).toBe('');
    expect(researchNoteFor({ agentMode: 'build', config: { research: true } }, new Set(['read_file']))).toBe('');
  });
});
