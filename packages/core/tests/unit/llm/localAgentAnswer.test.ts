import { afterEach, describe, expect, it } from 'vitest';
import { HumanMessage } from '@langchain/core/messages';
import { LocalAgentModel, setLocalAgentRunner, type LocalAgentOutput } from '../../../src/llm/localAgent.js';
import { DEFAULT_AGENT_CONFIG } from '../../../src/agent/constants.js';

function runnerYielding(outputs: LocalAgentOutput[]) {
  setLocalAgentRunner(async function* () { for (const output of outputs) yield output; });
}

async function reply(outputs: LocalAgentOutput[]) {
  runnerYielding(outputs);
  const model = new LocalAgentModel({ ...DEFAULT_AGENT_CONFIG, model: 'claude-cli:default' } as never, 'claude-cli:default');
  const tokens: string[] = [];
  const result = await model.invoke([new HumanMessage('review the project')], {
    callbacks: [{ handleLLMNewToken: (token: string) => { tokens.push(token); } }],
  });
  return { content: result.content, tokens };
}

afterEach(() => setLocalAgentRunner(undefined as never));

describe('LocalAgentModel', () => {
  it('replies with the final answer, while the notes before it only stream live', async () => {
    const { content, tokens } = await reply([
      { text: "I'll start by looking at the project structure." },
      { text: 'Next I will read the roadmap.' },
      { answer: '## What the project is\n\nA monorepo for…' },
    ]);
    expect(content).toBe('## What the project is\n\nA monorepo for…');
    expect(tokens.join('')).toContain('project structure');
  });

  it('falls back to the streamed text when the runner sends no answer', async () => {
    const { content } = await reply([{ text: 'Only ' }, { text: 'streamed.' }]);
    expect(content).toBe('Only streamed.');
  });
});
