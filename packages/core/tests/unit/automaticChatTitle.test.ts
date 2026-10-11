import { describe, expect, it, vi } from 'vitest';
import { CHAT_TITLE_MODELS, chatTitleModel, cleanChatTitle, createAutomaticChatTitles, type ChatTitleRequest } from '../../src/services/session/automaticChatTitle.js';
import { preferencesSchema } from '../../src/services/settings/preferences.js';

function setup() {
  let title: string | null = null;
  const preferences = { autoChatTitles: true, chatTitleModel: '' };
  const generator = createAutomaticChatTitles(() => preferences);
  const ask = vi.fn(async (_model: string, _prompt: string) => 'Fix login redirect');
  const saveTitle = vi.fn(async (next: string) => { title = next; return true; });
  const request: ChatTitleRequest = { sessionName: 'code-one', text: 'Please fix the redirect after signing in', model: 'anthropic:claude-sonnet-5-5', persistHistory: true, ask, readTitle: async () => title, saveTitle };
  return { preferences, generator, ask, saveTitle, request, rename: (next: string) => { title = next; } };
}

describe('automatic chat titles', () => {
  it('defaults existing settings to automatic naming without a selected override', () => {
    const preferences = preferencesSchema.parse({});
    expect(preferences.autoChatTitles).toBe(true);
    expect(preferences.chatTitleModel).toBe('');
    expect(() => preferencesSchema.parse({ chatTitleModel: 'not a model' })).toThrow();
  });
  it('uses each provider default, explicit overrides, and the configured local/custom model', () => {
    for (const [provider, model] of Object.entries(CHAT_TITLE_MODELS)) expect(chatTitleModel(`${provider}:expensive`, '')).toBe(model);
    expect(chatTitleModel('anthropic:claude-sonnet-5-5', 'openai:chosen')).toBe('openai:chosen');
    for (const model of ['ollama:qwen3:4b', 'compatible:custom', 'claude-cli:sonnet', 'codex-cli:default']) expect(chatTitleModel(model, '')).toBe(model);
  });
  it('generates once, with bounded first-message data and no conversation history', async () => {
    const { generator, request, ask, saveTitle } = setup();
    await Promise.all([generator.generate({ ...request, text: 'x'.repeat(5000) }), generator.generate(request)]);
    expect(ask).toHaveBeenCalledOnce();
    expect(ask.mock.calls[0]?.[0]).toBe('anthropic:claude-haiku-5-5');
    expect(ask.mock.calls[0]?.[1].length).toBeLessThan(2500);
    expect(saveTitle).toHaveBeenCalledWith('Fix login redirect');
  });
  it('does nothing when disabled, history is off, the message is empty, or a name exists', async () => {
    for (const mode of ['disabled', 'private', 'empty', 'named']) {
      const { preferences, generator, request, ask, rename } = setup();
      if (mode === 'disabled') preferences.autoChatTitles = false;
      if (mode === 'private') request.persistHistory = false;
      if (mode === 'empty') request.text = '';
      if (mode === 'named') rename('My own title');
      await generator.generate(request);
      expect(ask).not.toHaveBeenCalled();
    }
  });
  it('does not overwrite a manual rename, opt-out, or deletion while the model is answering', async () => {
    for (const mode of ['rename', 'disable', 'delete']) {
      const { preferences, generator, request, saveTitle, rename } = setup();
      let resolve!: (value: string) => void;
      const pending = new Promise<string>(done => { resolve = done; });
      const work = generator.generate({ ...request, ask: () => pending });
      await Promise.resolve();
      if (mode === 'rename') rename('Manually renamed');
      if (mode === 'disable') preferences.autoChatTitles = false;
      if (mode === 'delete') generator.forget(request.sessionName);
      resolve('Generated title');
      await work;
      expect(saveTitle).not.toHaveBeenCalled();
    }
  });
  it('never propagates a provider failure and does not silently retry another provider', async () => {
    const { generator, request, saveTitle } = setup();
    const ask = vi.fn(async () => { throw new Error('Unavailable'); });
    await expect(generator.generate({ ...request, ask })).resolves.toBeUndefined();
    expect(ask).toHaveBeenCalledOnce();
    expect(saveTitle).not.toHaveBeenCalled();
  });
  it('rejects paragraphs or reasoning and normalizes a bounded title', () => {
    for (const text of ['', 'One\nTwo', '```title```', '<think>reason</think>']) expect(cleanChatTitle(text)).toBeNull();
    expect(cleanChatTitle('"Fix  login redirect"')).toBe('Fix login redirect');
    expect(cleanChatTitle('x'.repeat(200))).toHaveLength(80);
  });
});
