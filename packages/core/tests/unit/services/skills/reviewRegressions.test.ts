import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestApproval, setGlobalApprovalHandler, setApprovalProjectRoot } from '../../../../src/services/agent/approval.js';
import { applyApprovalChoice, createApprovalSessionState, shouldAutoApprove } from '../../../../src/services/agent/approvalChoice.js';
import { DEFAULT_AGENT_CONFIG } from '../../../../src/agent/constants.js';
import { savePermissionRules } from '../../../../src/services/agent/permissionRules.js';
import { loadSkillsFromDir } from '../../../../src/services/skillLoader.js';
import { PluginManager } from '../../../../src/plugins/PluginManager.js';
import { withParentAgentContext } from '../../../../src/agent/parentContext.js';
import type { AgentRuntime } from '../../../../src/types/agent_runtime.js';
import { getSkillAccess } from '../../../../src/services/skills/SkillAccess.js';
import { groupToolMessages } from '../../../../../../apps/desktop/src/renderer/src/utils/groupToolMessages.js';
import { artifactPreviewData } from '../../../../../../apps/desktop/src/main/artifacts/artifactPreview.js';

const temporary: string[] = [];
function directory() { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'review-regression-')); temporary.push(root); return root; }
afterEach(() => { setGlobalApprovalHandler(null); setApprovalProjectRoot(''); temporary.splice(0).forEach(root => fs.rmSync(root, { recursive: true, force: true })); });

describe('review regressions', () => {
  it('requires a human handler even when saved permissions allow shell and network', async () => {
    const root = directory();
    savePermissionRules(root, { allow: { shell: true, skill_network: true }, deny: {} });
    setApprovalProjectRoot(root);
    setGlobalApprovalHandler(null);
    expect((await requestApproval('skill_network', 'Fixture network request'))[0]).toBe(false);
    const handler = vi.fn().mockResolvedValue([false, 'Declined']);
    setGlobalApprovalHandler(handler);
    expect(await requestApproval('skill_network', 'Fixture network request')).toEqual([false, 'Declined']);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('denies network escalation by subagents before invoking the approval UI', async () => {
    const handler = vi.fn().mockResolvedValue([true, 'Approved']);
    setGlobalApprovalHandler(handler);
    const agent = { config: { isSubagent: true } } as AgentRuntime;
    const result = await withParentAgentContext({ agent, role: 'coding', agentMode: 'build' }, () => requestApproval('skill_network', 'Fixture'));
    expect(result[0]).toBe(false);
    expect(handler).not.toHaveBeenCalled();
  });

  it('never turns a network approval into a saved or session-wide permission', () => {
    const config = { ...DEFAULT_AGENT_CONFIG, autoApproveShell: true, autoApproveEdits: true, isSubagent: true };
    const session = createApprovalSessionState();
    expect(shouldAutoApprove('skill_network', config, session)).toBe(false);
    expect(applyApprovalChoice('always', 'skill_network', 'Fixture', config, session)).toEqual([true, 'approved by user', false]);
    expect(session).toEqual({ autoApproveShell: false, autoApproveEdits: false });
  });

  it('preserves plugin agent, runtime, and network declarations through both adapters', () => {
    const root = directory();
    const skill = path.join(root, 'fixture'); fs.mkdirSync(skill);
    fs.writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: fixture\ndescription: Fixture\nagents: [coding]\nruntime: python\nrequires: [pandas]\nnetwork: true\n---\nFixture instructions.');
    const skills = loadSkillsFromDir(root, 'plugin');
    const manager = new PluginManager(root);
    Object.assign(manager, { plugins: [{ skills }] });
    expect(manager.getSkills()[0]).toMatchObject({ name: 'plugin:fixture', agents: ['coding'], runtime: 'python', network: true, requires: ['pandas'] });
    expect(getSkillAccess(manager.getSkills()[0], 'cowork').canExecute).toBe(false);
  });

  it('consumes a nonadjacent result once and keeps the intervening message', () => {
    const messages = [
      { id: 'activity', role: 'activity' as const, content: 'Reading fixture', timestamp: '' },
      { id: 'notice', role: 'assistant' as const, content: 'Progress', timestamp: '' },
      { id: 'result', role: 'tool' as const, kind: 'output' as const, content: 'Done', meta: 'Reading fixture', timestamp: '' },
    ];
    const grouped = groupToolMessages(messages);
    expect(grouped.map(item => item.id)).toEqual(['result', 'notice']);
  });

  it('does not pair a result explicitly labelled for a different activity', () => {
    const grouped = groupToolMessages([
      { id: 'first', role: 'activity', content: 'First tool', timestamp: '' },
      { id: 'second', role: 'tool', kind: 'output', content: 'Done', meta: 'Second tool', timestamp: '' },
    ]);
    expect(grouped.map(item => item.id)).toEqual(['first', 'second']);
  });

  it('serves bounded binary previews without platform-dependent file URLs', async () => {
    const root = directory(); const file = path.join(root, "chart #1's.png");
    fs.writeFileSync(file, Buffer.from([137, 80, 78, 71]));
    expect(await artifactPreviewData(file)).toBe('data:image/png;base64,iVBORw==');
    const unsupported = path.join(root, 'script.html'); fs.writeFileSync(unsupported, '<!doctype html><p>unsupported</p>');
    await expect(artifactPreviewData(unsupported)).rejects.toThrow('Only images, PDFs, DOCX, and PPTX support binary previews.');
    const large = path.join(root, 'large.pdf'); fs.writeFileSync(large, ''); fs.truncateSync(large, 26 * 1024 * 1024);
    await expect(artifactPreviewData(large)).rejects.toThrow('25 MB');
  });
});
