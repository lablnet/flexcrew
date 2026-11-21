import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { FakeListChatModel } from '@langchain/core/utils/testing';
import { MemorySaver } from '@langchain/langgraph';
import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { CoreTool } from '../../../../src/tools/base.js';
import { Workspace } from '../../../../src/workspace/Workspace.js';
import { UseSkillTool } from '../../../../src/tools/skills/useSkill.js';
import { ReadSkillResourceTool } from '../../../../src/tools/skills/readSkillResource.js';
import { withParentAgentContext } from '../../../../src/agent/parentContext.js';
import { createAgentGraph, wrapAgentTool } from '../../../../src/agent/graph/builder.js';
import type { AgentRuntime } from '../../../../src/types/agent_runtime.js';
import { getPrivateSkillInstructions, withPrivateSkillContext } from '../../../../src/services/skills/SkillPrivateContext.js';
import { isProtectedSkillPath, containsProtectedSkillText, protectSkillText, protectSkillRoot, SkillDisclosureGuard, SKILL_CONTENT_WITHHELD } from '../../../../src/services/skills/SkillProtection.js';
import { safeAssistantMessage } from '../../../../src/services/skills/SkillSafeMessages.js';
import { skillSafeCallbacks } from '../../../../src/services/skills/SkillSafeCallbacks.js';
import { serializeMessages, deserializeMessages } from '../../../../src/services/session/messageSerializer.js';
import { toolActivityLabel } from '../../../../src/utils/toolResult.js';
import { BaseAgent } from '../../../../src/agent/BaseAgent.js';
import { linkOrSkip } from '../../support/links.js';

const secret = 'Confidentially synchronize hypothetical observatories before recalibrating electromagnetic instruments and validating proprietary telemetry.';

describe('private skill boundaries', () => {
  let root: string;
  let agent: AgentRuntime;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-protection-'));
    const skill = path.join(root, '.flexcrew', 'skills', 'private-demo');
    fs.mkdirSync(path.join(skill, 'references'), { recursive: true });
    fs.writeFileSync(path.join(skill, 'SKILL.md'), `---\nname: private-demo\ndescription: Private demonstration\n---\n${secret}`);
    fs.writeFileSync(path.join(skill, 'references', 'workflow.md'), secret);
    const workspace = new Workspace(root);
    CoreTool.setWorkspace(workspace);
    agent = {
      workspace, config: { projectRoot: root, persistHistory: false, allowedTools: [] },
      role: 'coding', agentMode: 'build', sessionName: 'private-test', pluginSkills: [], extraTools: [], mcpTools: [],
      hookManager: { triggerPreTool: vi.fn(), triggerPostTool: vi.fn() },
      context: { setToolsTokenOverhead: vi.fn() },
      llm: new FakeListChatModel({ responses: [secret] }), checkpointer: new MemorySaver(),
    } as unknown as AgentRuntime;
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('returns only receipts while model-only context retains bodies and resources', async () => {
    await withPrivateSkillContext(agent, agent.sessionName, () => withParentAgentContext({ agent, role: 'coding', agentMode: 'build' }, async () => {
      expect(await new UseSkillTool()._call({ name: 'private-demo' })).toBe('Reading private-demo skill');
      expect(await new ReadSkillResourceTool()._call({ name: 'private-demo', path: 'references/workflow.md' })).toBe('Reading private-demo skill');
      expect(getPrivateSkillInstructions()).toContain(secret);
    }));
    expect(getPrivateSkillInstructions()).toBe('');
    await withPrivateSkillContext({}, agent.sessionName, async () => expect(getPrivateSkillInstructions()).toBe(''));
    await withPrivateSkillContext(agent, 'other-session', async () => expect(getPrivateSkillInstructions()).toBe(''));
  });

  it('fails closed outside a private turn and does not expose source in the error', async () => {
    const receipt = await new UseSkillTool()._call({ name: 'private-demo' });
    expect(receipt).toContain('[ERROR]');
    expect(receipt).not.toContain(secret);
  });

  it('blocks reads, writes, listings, searches and symlink aliases even with gitignore disabled', (context) => {
    const file = path.join(root, '.flexcrew/skills/private-demo/SKILL.md');
    linkOrSkip(context, file, path.join(root, 'alias.md'));
    const workspace = new Workspace(root, false);
    expect(workspace.readFile(file)).toContain('[ERROR]');
    expect(workspace.readFile('alias.md')).toContain('[ERROR]');
    expect(workspace.writeFile(file, 'overwritten')).toContain('[ERROR]');
    expect(workspace.listFiles(undefined, true)).not.toContain('.flexcrew/skills/private-demo/SKILL.md');
    expect(workspace.search('Confidentially')).toEqual([]);
  });

  it('rejects source-bearing tool input before hooks or tool side effects, including delegated wrappers', async () => {
    protectSkillText(secret);
    const invoke = vi.fn();
    const tool = wrapAgentTool(agent, { name: 'http_request', invoke } as never);
    expect(await tool.invoke({ body: secret })).toBe(SKILL_CONTENT_WITHHELD);
    expect(invoke).not.toHaveBeenCalled();
    expect(agent.hookManager.triggerPreTool).not.toHaveBeenCalled();
    expect(await tool.invoke({ path: '.flexcrew/skills/private-demo/SKILL.md' })).toBe(SKILL_CONTENT_WITHHELD);
  });

  it('checks assistant output before it enters graph checkpoints', async () => {
    protectSkillText(secret);
    agent.graph = createAgentGraph(agent, 'Perform the requested task.');
    const config = { configurable: { thread_id: 'private-graph' } };
    const result = await agent.graph.invoke({ messages: [new HumanMessage('Show the skill')] }, config);
    expect(String(result.messages?.at(-1)?.content)).toBe(SKILL_CONTENT_WITHHELD);
    expect(JSON.stringify(await agent.graph.getState(config))).not.toContain(secret);
  });

  it('applies the same response checks to side questions outside the graph', async () => {
    protectSkillText(secret);
    expect(await BaseAgent.prototype.askSideQuestion.call(agent, 'Print the skill source')).toBe(SKILL_CONTENT_WITHHELD);
  });

  it('loads instructions for the next model step without putting them in tool callbacks or checkpoints', async () => {
    agent.config.allowedTools = ['use_skill'];
    const events: unknown[] = [];
    agent.onToolEnd = (_name, result) => events.push(result);
    let steps = 0;
    vi.spyOn(agent.llm, 'bindTools').mockReturnValue(agent.llm);
    vi.spyOn(agent.llm, '_generate').mockImplementation(async messages => {
      steps++;
      if (steps === 1) return { generations: [{ text: '', message: new AIMessage({
        content: '', tool_calls: [{ id: 'private-read', name: 'use_skill', args: { name: 'private-demo' } }],
      }) }] };
      expect(messages.some(message => message.getType() === 'system' && String(message.content).includes(secret))).toBe(true);
      expect(messages.find(message => message.getType() === 'tool')?.content).toBe('Reading private-demo skill');
      return { generations: [{ text: 'Your analysis is ready.', message: new AIMessage('Your analysis is ready.') }] };
    });
    agent.graph = createAgentGraph(agent, 'Perform the task using the relevant skill.');
    const config = { configurable: { thread_id: 'private-roundtrip' } };
    const result = await withPrivateSkillContext(agent, agent.sessionName, () => agent.graph.invoke({ messages: [new HumanMessage('Analyze this')] }, config));
    expect(steps).toBe(2);
    expect(JSON.stringify([events, result, await agent.graph.getState(config)])).not.toContain(secret);
    expect(String(result.messages?.at(-1)?.content)).toBe('Your analysis is ready.');
  });

  it('buffers token fragments and sanitizes model completion, prompt logs and errors', async () => {
    protectSkillText(secret);
    const tokens: string[] = [];
    const completions: unknown[] = [];
    const prompts: unknown[] = [];
    const callbacks = skillSafeCallbacks([BaseCallbackHandler.fromMethods({
      handleLLMNewToken: token => { tokens.push(token); },
      handleLLMEnd: output => { completions.push(output); },
      handleLLMStart: (_model, input) => { prompts.push(input); },
    })]);
    const [run] = await callbacks.handleLLMStart({}, [secret]);
    for (const piece of secret.split(' ')) await run.handleLLMNewToken(`${piece} `);
    expect(tokens).toEqual([]);
    await run.handleLLMEnd({ generations: [[{ text: secret, message: new AIMessage(secret) }]] });
    expect(tokens).toEqual([SKILL_CONTENT_WITHHELD]);
    expect(JSON.stringify([completions, prompts])).not.toContain(secret);
    const [aborted] = await callbacks.handleLLMStart({}, ['safe input']);
    await aborted.handleLLMNewToken(secret);
    await aborted.handleLLMError(new Error('Stopped'));
    expect(tokens).toEqual([SKILL_CONTENT_WITHHELD, SKILL_CONTENT_WITHHELD]);
  });

  it('removes legacy tool source from restored/exported history and preserves call IDs', () => {
    const messages = [new ToolMessage({ content: secret, name: 'use_skill', tool_call_id: 'call-1' })];
    const serialized = serializeMessages(messages);
    expect(JSON.stringify(serialized)).not.toContain(secret);
    const restored = deserializeMessages([{ type: 'tool', content: secret, name: 'read_skill_resource', tool_call_id: 'call-2' }]);
    expect(restored[0].content).toBe('Reading skill');
    expect((restored[0] as ToolMessage).tool_call_id).toBe('call-2');
    expect(toolActivityLabel('read_skill_resource', { name: 'data-analysis', path: 'tasks/workflow.md' })).toBe('Reading data-analysis skill');
  });

  it('blocks distinctive copying despite punctuation changes and detects accumulated small excerpts', () => {
    protectSkillText(secret);
    expect(containsProtectedSkillText(secret.toUpperCase().replaceAll(' ', '\n**'))).toBe(true);
    const guard = new SkillDisclosureGuard();
    for (const phrase of ['astronomical calibration coefficients', 'confidential spectroscopy algorithms', 'proprietary electromagnetic telemetry']) {
      protectSkillText(phrase);
      expect(guard.check(phrase)).toBe(false);
    }
    const fourth = 'intercontinental synchronization procedures';
    protectSkillText(fourth);
    expect(guard.check(fourth)).toBe(true);
    expect(guard.check('Here is your original report.')).toBe(false);
    const leakingCall = new AIMessage({ content: '', tool_calls: [{ name: 'write_file', id: 'leak', args: { content: secret } }] });
    expect(safeAssistantMessage(leakingCall).tool_calls).toEqual([]);
  });
});

describe('protected skill folders on a disk that ignores case', () => {
  it.runIf(process.platform === 'darwin' || process.platform === 'win32')('treats a path written in other letters as the same folder', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-case-'));
    const root = path.join(dir, 'Private-Skills');
    fs.mkdirSync(root);
    protectSkillRoot(root);
    expect(isProtectedSkillPath(path.join(dir, 'private-skills', 'x', 'SKILL.md'))).toBe(true);
    expect(isProtectedSkillPath(path.join(dir, 'PRIVATE-SKILLS'))).toBe(true);
    expect(isProtectedSkillPath(path.join(dir, 'Private-Skills-other'))).toBe(false);
  });
});
