import { describe, expect, it } from 'vitest';
import { askWithModel } from '../../../src/services/agent/safetyCheck.js';
import { preferencesSchema } from '../../../src/services/settings/preferences.js';

const agent = (model: string) => {
  const asked: string[] = [];
  return { asked, agent: { config: { model } as never, askSideQuestion: async (prompt: string) => { asked.push(prompt); return 'side answer'; }, context: { state: { messages: [] } } } };
};

describe('askWithModel', () => {
  it('uses the chat\'s own side question when no model is named or the named one is the chat\'s own', async () => {
    const { agent: a, asked } = agent('openai:gpt-x');
    expect(await askWithModel(a, undefined, 'one')).toBe('side answer');
    expect(await askWithModel(a, '  ', 'two')).toBe('side answer');
    expect(await askWithModel(a, 'openai:gpt-x', 'three')).toBe('side answer');
    expect(asked).toEqual(['one', 'two', 'three']);
  });

  it('refuses a model it cannot create instead of quietly using another', async () => {
    const { agent: a } = agent('openai:gpt-x');
    await expect(askWithModel(a, 'nonsense:model', 'q')).rejects.toThrow();
  });
});

describe('suggestionModel preference', () => {
  const base = preferencesSchema.parse({});
  it('is empty by default and accepts provider:model only', () => {
    expect(base.suggestionModel).toBe('');
    expect(preferencesSchema.parse({ suggestionModel: ' anthropic:claude-haiku-4-5 ' }).suggestionModel).toBe('anthropic:claude-haiku-4-5');
    expect(() => preferencesSchema.parse({ suggestionModel: 'not a model' })).toThrow();
  });
});
