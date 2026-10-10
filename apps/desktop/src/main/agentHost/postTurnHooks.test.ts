import { describe, expect, it } from 'vitest';
import { createPostTurnHooks, type PostTurnHost } from './postTurnHooks.js';

const human = (text: string) => ({ getType: () => 'human', content: text });
const ai = (text: string, tools: string[] = []) => ({ getType: () => 'ai', content: text, tool_calls: tools.map(name => ({ name })) });

type Todo = { content: string; status: 'pending' | 'in_progress' | 'completed' | 'cancelled' };
function setup(over: { suggestions?: boolean; call?: boolean; answer?: string; busy?: boolean; open?: boolean; finishCheck?: boolean; designCheck?: boolean; snapshots?: unknown[]; todos?: Todo[]; mode?: string; permissionMode?: string; messages?: Array<{ getType(): string; content: unknown }> } = {}) {
  const emitted: Array<[string, unknown]> = [];
  const asked: string[] = [];
  const host: PostTurnHost = {
    sessionName: () => 'code-1',
    processing: () => over.busy === true,
    session: {
      config: { agentMode: over.mode ?? 'build', permissionMode: over.permissionMode },
      boot: { agent: { workspace: { root: '/nowhere' }, editSnapshots: { all: () => (over.snapshots ?? []) as never }, scope: { todos: over.todos ?? [] }, context: { state: { messages: over.messages ?? [human('add a login page'), ai('Done.')] } } } },
    },
  };
  const hooks = createPostTurnHooks({
    preferences: () => ({ promptSuggestions: over.suggestions !== false, autoDesignCheck: over.designCheck === true, suggestionModel: '', finishCheck: over.finishCheck !== false }),
    designState: () => ({ hasHandoffPackage: true, previewRunning: true, routedScreens: 2 }),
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
      preferences: () => ({ promptSuggestions: true, autoDesignCheck: false, suggestionModel: '', finishCheck: true }),
      callActive: () => false, viewingScheduleRun: () => false, isOpen: () => true, emit: () => undefined,
      ask: async () => { throw new Error('model down'); },
    });
    expect(() => hooks.onTurnComplete(host)).not.toThrow();
    await settle();
  });

  it('sends one finish check, and no suggestion, when the turn changed files without checking them', async () => {
    const { hooks, host, emitted, asked } = setup({ messages: [human('add a login page'), ai('', ['read_file', 'edit_file']), ai('Done.')] });
    hooks.onTurnComplete(host);
    await settle();
    expect(emitted).toHaveLength(1);
    const [channel, payload] = emitted[0] as [string, { kind: string; sessionName: string; text: string }];
    expect(channel).toBe('pr:event');
    expect(payload).toMatchObject({ kind: 'fix', sessionName: 'code-1' });
    expect(payload.text).toMatch(/^\[Finish check\] You changed files and ran nothing afterwards/);
    expect(asked).toEqual([]);
  });

  it('sends a finish check for an unfinished task list of the chat', async () => {
    const { hooks, host, emitted } = setup({ todos: [{ content: 'Write tests', status: 'pending' }, { content: 'Form', status: 'completed' }] });
    hooks.onTurnComplete(host);
    await settle();
    expect((emitted[0][1] as { text: string }).text).toContain('Your task list still has 1 unfinished item:\n- Write tests');
  });

  it('does not check the turn its own message started, a verified change, or a chat that is not a Code chat', async () => {
    const unchecked = [ai('', ['edit_file']), ai('Done.')];
    const quiet = [
      { messages: [human('[Finish check] You changed files and ran nothing afterwards to check the change.'), ...unchecked] },
      { messages: [human('add it'), ai('', ['edit_file', 'run_tests']), ai('Done, tests pass.')] },
      { messages: [human('add it'), ...unchecked], mode: 'cowork' },
      { messages: [human('add it'), ...unchecked], finishCheck: false },
      { messages: [human('add it'), ...unchecked], permissionMode: 'plan' },
      { messages: [human('add it'), ...unchecked], open: false },
    ];
    for (const over of quiet) {
      const { hooks, host, emitted } = setup({ suggestions: false, ...over });
      hooks.onTurnComplete(host);
      await settle();
      expect(emitted).toEqual([]);
    }
  });

  it('offers no suggestion after a message FlexCrew sent itself', async () => {
    const { hooks, host, emitted } = setup({ messages: [human('[Background work finished]\nSpecialist "A" (sub-1) finished.'), ai('The specialist found nothing.')] });
    hooks.onTurnComplete(host);
    await settle();
    expect(emitted).toEqual([]);
  });

  it('reads the whole turn when the user added a message to it', async () => {
    const steered = { getType: () => 'human', content: 'use tabs', additional_kwargs: { steered: true } };
    // The edit came before the steered message; it still belongs to this turn and was never checked.
    const { hooks, host, emitted } = setup({ messages: [human('add a login page'), ai('', ['edit_file']), steered, ai('Done.')] });
    hooks.onTurnComplete(host);
    await settle();
    expect((emitted[0][1] as { text: string }).text).toContain('ran nothing afterwards');

    // A turn the finish check started stays "ours" even with a message added to it: no second check.
    const again = setup({ suggestions: false, messages: [human('[Finish check] You changed files and ran nothing afterwards to check the change.'), ai('', ['edit_file']), steered, ai('Done.')] });
    again.hooks.onTurnComplete(again.host);
    await settle();
    expect(again.emitted).toEqual([]);
  });

  it('sends the design check for a turn that changed files, though the turn has not finished unwinding', async () => {
    // The turn reports "complete" while the chat still counts as working; the check must not wait for an idle chat here.
    const started = { getType: () => 'human', content: 'restyle the header', additional_kwargs: { timestamp: '2026-01-01T10:00:00.000Z' } };
    const snapshots = [{ createdAt: '2026-01-01T10:00:05.000Z', files: { 'src/Header.tsx': 'old' } }];
    const { hooks, host, emitted } = setup({ suggestions: false, finishCheck: false, designCheck: true, busy: true, snapshots, messages: [started, ai('', ['edit_file', 'run_tests']), ai('Restyled.')] });
    hooks.onTurnComplete(host);
    await settle();
    expect(emitted).toHaveLength(1);
    expect(emitted[0][0]).toBe('pr:event');
    expect((emitted[0][1] as { text: string }).text).toMatch(/^\[Automatic design check\]/);
  });

  it('sends no design check when the turn changed no files or the setting is off', async () => {
    const started = { getType: () => 'human', content: 'explain the header', additional_kwargs: { timestamp: '2026-01-01T10:00:00.000Z' } };
    const snapshots = [{ createdAt: '2026-01-01T10:00:05.000Z', files: { 'src/Header.tsx': 'old' } }];
    for (const over of [{ designCheck: true, snapshots: [] }, { designCheck: false, snapshots }]) {
      const { hooks, host, emitted } = setup({ suggestions: false, finishCheck: false, messages: [started, ai('It is a header.')], ...over });
      hooks.onTurnComplete(host);
      await settle();
      expect(emitted).toEqual([]);
    }
  });
});
