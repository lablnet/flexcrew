import { afterEach, describe, expect, it } from 'vitest';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { LocalAgentModel, setLocalAgentRunner, type LocalAgentRequest } from '../../../src/llm/localAgent.js';
import { buildTurnModelMessages } from '../../../src/agent/prompt/turn.js';

describe('the prompt an installed CLI agent gets', () => {
  let seen: LocalAgentRequest | undefined;
  afterEach(() => { seen = undefined; });

  async function promptFor(messages: Parameters<LocalAgentModel['invoke']>[0]): Promise<string> {
    setLocalAgentRunner(async function* (request) { seen = request; yield { text: 'ok' }; });
    await new LocalAgentModel({ agentMode: 'chat', sessionName: 'c-1' } as any, 'sonnet').invoke(messages);
    return seen!.prompt;
  }

  it('includes what FlexCrew says for this turn, but not its own role prompt', async () => {
    const turn = buildTurnModelMessages('ROLE PROMPT for FlexCrew models', [new HumanMessage('What is new in Node 26?')], undefined, 'RESEARCH IS ON for this chat.');
    const prompt = await promptFor(turn);
    expect(prompt).toContain('RESEARCH IS ON for this chat.');
    expect(prompt).toContain('User: What is new in Node 26?');
    expect(prompt).not.toContain('ROLE PROMPT');
    // After the conversation, right before the CLI answers.
    expect(prompt.indexOf('RESEARCH IS ON')).toBeGreaterThan(prompt.indexOf('User: What is new in Node 26?'));
  });

  it('sends no context when the turn has none', async () => {
    const prompt = await promptFor([new SystemMessage('ROLE PROMPT'), new HumanMessage('hi')]);
    expect(prompt).not.toContain('Current project context');
  });
});
