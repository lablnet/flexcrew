import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { prepareModelHistory } from '../../../src/llm/modelHistory.js';
import { createChatModel } from '../../../src/llm/factory.js';
import { DEFAULT_AGENT_CONFIG } from '../../../src/agent/constants.js';
import { setProviderCredentialResolver } from '../../../src/llm/credentials.js';

afterEach(() => { vi.unstubAllGlobals(); setProviderCredentialResolver(undefined); });

describe('portable model history', () => {
  it('sends valid Claude API payloads after switching from Gemini through a tool-bound adapter', async () => {
    const requests: Array<Record<string, any>> = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: unknown, options: RequestInit) => {
      requests.push(JSON.parse(String(options.body)));
      return new Response(JSON.stringify({ id: 'msg-fixture', type: 'message', role: 'assistant', model: 'claude-sonnet-4-5',
        content: [{ type: 'text', text: 'Switched successfully' }], stop_reason: 'end_turn', stop_sequence: null,
        usage: { input_tokens: 20, output_tokens: 3 },
      }), { headers: { 'content-type': 'application/json' } });
    }));
    setProviderCredentialResolver(() => ({ apiKey: 'fixture-only', baseURL: 'https://fixture.invalid/v1' }));
    const model = createChatModel({ ...DEFAULT_AGENT_CONFIG, model: 'anthropic:claude-sonnet-4-5', stream: false });
    const foreign = new AIMessage({ content: [{ type: 'thinking', thinking: 'Unsigned Gemini thought' }, { type: 'text', text: 'Previous answer' }], additional_kwargs: { flexcrew_model: 'google:gemini-2.5-flash' } });
    const result = await model.bindTools!([]).invoke([new HumanMessage('Hello'), foreign, new HumanMessage('Continue')]);
    expect(result.content).toBe('Switched successfully');
    expect(requests).toHaveLength(1);
    expect(JSON.stringify(requests[0].messages)).toContain('Previous answer');
    expect(JSON.stringify(requests[0].messages)).not.toContain('Unsigned Gemini thought');
    expect(JSON.stringify(requests[0].messages)).not.toContain('"type":"thinking"');
    expect(foreign.content).toHaveLength(2);
  });
  it('removes Gemini thinking before Claude without changing the saved reply', () => {
    const original = new AIMessage({ content: [
      { type: 'thinking', thinking: 'Gemini thought' }, { type: 'text', text: 'Hello' },
    ], additional_kwargs: { flexcrew_model: 'google:gemini-2.5-flash' } });
    const [prepared] = prepareModelHistory([original], 'anthropic:claude-sonnet-4-5');
    expect(prepared.content).toEqual([{ type: 'text', text: 'Hello' }]);
    expect(original.content).toHaveLength(2);
    expect(prepared.additional_kwargs.flexcrew_model).toBe('google:gemini-2.5-flash');
  });

  it('removes signed foreign reasoning and provider metadata but preserves tool pairing', () => {
    const original = new AIMessage({ id: 'reply', content: [
      { type: 'thinking', thinking: 'Foreign thought', signature: 'foreign-signature' },
    ], tool_calls: [{ id: 'call', name: 'read_file', args: { path: 'a.ts' } }],
    additional_kwargs: { flexcrew_model: 'google:gemini', __gemini_function_call_thought_signatures__: { call: 'secret-signature' } },
    response_metadata: { reasoning: 'provider-specific' } });
    const tool = new ToolMessage({ content: 'result', tool_call_id: 'call' });
    const [prepared, result] = prepareModelHistory([original, tool], 'anthropic:claude-sonnet');
    expect(prepared.content).toEqual([]);
    expect((prepared as AIMessage).tool_calls).toEqual(original.tool_calls);
    expect(prepared.id).toBe('reply');
    expect(prepared.additional_kwargs.__gemini_function_call_thought_signatures__).toBeUndefined();
    expect(prepared.response_metadata).toEqual({});
    expect(result).toBe(tool);
    expect(original.additional_kwargs.__gemini_function_call_thought_signatures__).toBeDefined();
  });

  it('preserves signed same-model Claude tool turns, but excludes incomplete signatures', () => {
    const signed = new AIMessage({ content: [{ type: 'thinking', thinking: 'Original', signature: 'valid' }, { type: 'text', text: 'Answer' }], additional_kwargs: { flexcrew_model: 'anthropic:claude-sonnet' } });
    expect(prepareModelHistory([signed], 'anthropic:claude-sonnet')[0]).toBe(signed);
    const unsigned = new AIMessage({ content: [{ type: 'thinking', thinking: 'Interrupted' }, { type: 'text', text: 'Partial' }], additional_kwargs: signed.additional_kwargs });
    expect(prepareModelHistory([unsigned], 'anthropic:claude-sonnet')[0].content).toEqual([{ type: 'text', text: 'Partial' }]);
  });

  it('handles older untracked replies, reverse switches and thinking-only messages', () => {
    const human = new HumanMessage('Hello');
    const older = new AIMessage({ content: [{ type: 'thinking', thinking: 'old' }, { type: 'text', text: 'Visible' }] });
    expect(prepareModelHistory([human, older], 'anthropic:claude')[0]).toBe(human);
    expect(prepareModelHistory([older], 'openai:gpt-4o')[0].content).toEqual([{ type: 'text', text: 'Visible' }]);
    expect(prepareModelHistory([new AIMessage({ content: [{ type: 'reasoning', reasoning: 'private' }] })], 'google:gemini')).toEqual([]);
  });
});
