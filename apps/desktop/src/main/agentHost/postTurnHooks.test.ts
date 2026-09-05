import { describe, expect, it } from 'vitest';
import { createPostTurnHooks, type PostTurnHost } from './postTurnHooks.js';

const human = (text: string) => ({ getType: () => 'human', content: text });
const ai = (text: string) => ({ getType: () => 'ai', content: text });

function setup(over: { suggestions?: boolean; call?: boolean; answer?: string; busy?: boolean; open?: boolean; messages?: Array<{ getType(): string; content: unknown }> } = {}) {
  const emitted: Array<[string, unknown]> = [];
  const asked: string[] = [];
  const host: PostTurnHost = {
    sessionName: () => 'code-1',
    processing: () => over.busy === true,
    session: {
      config: { agentMode: 'build' },
      boot: { agent: { workspace: { root: '/nowhere' }, editSnapshots: { all: () => [] }, context: { state: { messages: over.messages ?? [human('add a login page'), ai('Done.')] } } } },
    },
  };
  const hooks = createPostTurnHooks({
    preferences: () => ({ promptSuggestions: over.suggestions !== false, autoDesignCheck: false, suggestionModel: '' }),
    callActive: () => over.call === true,
    viewingScheduleRun: () => false,
    isOpen: () => over.open !== false,
    emit: (channel, payload) => emitted.push([channel, payload]),
    ask: async (_agent, _model, prompt) => { asked.push(prompt); return over.answer ?? 'Add tests for it'; },
  });
  return { hooks, host, emitted, asked };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

describe('post-turn hooks', () => {
  it('offers a suggestion for the chat that is still open and idle', async () => {
    const { hooks, host, emitted } = setup();
    hooks.onTurnComplete(host);
    await settle();
    expect(emitted).toEqual([['agent:prompt-suggestion', { sessionName: 'code-1', text: 'Add tests for it' }]]);
  });

  it('stays quiet when turned off, during a call, after a slash command, when the chat is busy or no longer open', async () => {
    for (const over of [{ suggestions: false }, { call: true }, { messages: [human('/context'), ai('x')] }, { busy: true }, { open: false }, { answer: 'NONE' }]) {
      const { hooks, host, emitted } = setup(over);
      hooks.onTurnComplete(host);
      await settle();
      expect(emitted).toEqual([]);
    }
  });

  it('never throws when the model fails', async () => {
    const { host } = setup();
    const hooks = createPostTurnHooks({
      preferences: () => ({ promptSuggestions: true, autoDesignCheck: false, suggestionModel: '' }),
      callActive: () => false, viewingScheduleRun: () => false, isOpen: () => true, emit: () => undefined,
      ask: async () => { throw new Error('model down'); },
    });
    expect(() => hooks.onTurnComplete(host)).not.toThrow();
    await settle();
  });
});
