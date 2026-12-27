import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentRuntime } from '../../../src/types/agent_runtime.js';
import { authorizeIntegrationTool } from '../../../src/services/connectors/agentAccess.js';
import { requestApproval } from '../../../src/services/agent/approval.js';
import { Workspace } from '../../../src/workspace/Workspace.js';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { linkOrSkip } from '../support/links.js';

vi.mock('../../../src/services/agent/approval.js', () => ({ requestApproval: vi.fn() }));
vi.mock('../../../src/services/skills/SkillRegistry.js', () => ({ createSkillRegistry: vi.fn() }));
const folders: string[] = [];
const fixture = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'integration-scope-'));
  folders.push(root);
  const workspace = new Workspace(root);
  return {
    workspace,
    agent: {
      workspace,
      config: { role: 'integration', agentMode: 'cowork' },
      mcpTools: [{ name: 'mcp_mail_send' }],
    } as unknown as AgentRuntime,
  };
};
afterEach(() => {
  vi.resetAllMocks();
  for (const root of folders.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('Integration filesystem and connector authorization', () => {
  it('uses workspace files without requesting a broader location', async () => {
    const { agent } = fixture();
    expect(
      await authorizeIntegrationTool(agent, 'read_file', { path: 'report.csv' })
    ).toBeUndefined();
    expect(requestApproval).not.toHaveBeenCalled();
  });

  it('denial cannot expand file scope, including LangChain tool-call envelopes', async () => {
    const { agent, workspace } = fixture();
    vi.mocked(requestApproval).mockResolvedValue([false, 'denied']);
    const target = path.join(workspace.root, '..', 'private', 'report.pdf');
    expect(
      await authorizeIntegrationTool(agent, 'read_file', {
        type: 'tool_call',
        args: { path: target },
      })
    ).toContain('DENIED');
    expect(workspace.isInScope(target)).toBe(false);
    expect(workspace.connectedDirs).toEqual([]);
  });

  it('approves only the requested file rather than its parent folder', async () => {
    const { agent, workspace } = fixture();
    vi.mocked(requestApproval).mockResolvedValue([true, 'approved']);
    const target = path.join(workspace.root, '..', 'selected.pdf');
    expect(await authorizeIntegrationTool(agent, 'read_file', { path: target })).toBeUndefined();
    expect(workspace.isInScope(target)).toBe(true);
    expect(workspace.isInScope(path.join(path.dirname(target), 'other.pdf'))).toBe(false);
  });

  it('blocks ignored files and runtime credentials even with access approval', async () => {
    const { agent } = fixture();
    vi.mocked(requestApproval).mockResolvedValue([true, 'approved']);
    expect(await authorizeIntegrationTool(agent, 'read_file', { path: '.env' })).toContain(
      'DENIED'
    );
    expect(
      await authorizeIntegrationTool(agent, 'read_file', { path: '.flexcrew/mcp.json' })
    ).toContain('DENIED');
  });

  it('does not follow a workspace symlink into an unapproved location', async (context) => {
    const { agent, workspace } = fixture();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'outside-integration-'));
    folders.push(outside);
    fs.writeFileSync(path.join(outside, 'private.txt'), 'private');
    linkOrSkip(context, outside, path.join(workspace.root, 'escape'));
    vi.mocked(requestApproval).mockResolvedValue([false, 'denied']);
    expect(workspace.isInScope('escape/private.txt')).toBe(false);
    expect(workspace.readFile('escape/private.txt')).toContain('[ERROR]');
    expect(
      await authorizeIntegrationTool(agent, 'read_file', { path: 'escape/private.txt' })
    ).toContain('DENIED');
    expect(workspace.isInScope('escape/new-file.txt')).toBe(false);
  });

  it('requires a human decision for connector and Git actions', async () => {
    const { agent } = fixture();
    vi.mocked(requestApproval).mockResolvedValue([false, 'denied']);
    expect(
      await authorizeIntegrationTool(agent, 'mcp_mail_send', { to: 'someone@example.test' })
    ).toContain('DENIED');
    expect(await authorizeIntegrationTool(agent, 'git_push', {})).toContain('DENIED');
    expect(requestApproval).toHaveBeenCalledWith(
      'integration_action',
      expect.stringContaining('mcp_mail_send')
    );
  });

  it('helpers cannot regain blocked tools or delegate recursively', async () => {
    const { agent } = fixture();
    agent.config.isSubagent = true;
    agent.config.role = 'email';
    agent.config.disallowedTools = ['mcp_mail_send'];
    expect(await authorizeIntegrationTool(agent, 'mcp_mail_send', {})).toContain('DENIED');
    expect(await authorizeIntegrationTool(agent, 'spawn_subagent', { role: 'coding' })).toContain(
      'DENIED'
    );
    expect(await authorizeIntegrationTool(agent, 'delegate_to_coding', {})).toContain('DENIED');
    expect(requestApproval).not.toHaveBeenCalled();
  });
});

describe('Cowork connector approvals', () => {
  it('requires approval for connector calls without restricting normal document tools', async () => {
    const { agent } = fixture();
    agent.config.role = 'cowork';
    agent.config.agentMode = 'cowork';
    vi.mocked(requestApproval).mockResolvedValue([false, 'denied']);
    expect(
      await authorizeIntegrationTool(agent, 'mcp_mail_send', { to: 'user@example.test' })
    ).toContain('DENIED');
    expect(
      await authorizeIntegrationTool(agent, 'create_document', { title: 'Report' })
    ).toBeUndefined();
  });
});
