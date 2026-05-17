import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import { StreamingHistory } from '../../../src/services/session/streamingHistory.js';

afterEach(() => vi.useRealTimers());
describe('streaming history persistence', () => {
  function fixture() {
    let saved: BaseMessage[] = [new HumanMessage('Extract')];
    const writes = vi.fn((messages: BaseMessage[]) => {
      saved = messages;
    });
    const journal = new StreamingHistory(() => saved, writes, 1, 'openai:original-model');
    return {
      journal,
      writes,
      get saved() {
        return saved;
      },
    };
  }
  it('saves streaming text before the model finishes, then replaces the draft', () => {
    vi.useFakeTimers();
    const f = fixture();
    f.journal.callbacks.handleLLMNewToken('Hello', {}, 'run-a');
    vi.advanceTimersByTime(200);
    expect(f.saved[1].content).toBe('Hello');
    expect(f.saved[1].additional_kwargs.flexcrew_model).toBe('openai:original-model');
    f.journal.callbacks.handleLLMNewToken(' world', {}, 'run-a');
    f.journal.callbacks.handleLLMEnd(
      { generations: [[{ message: new AIMessage('Hello world') }]] },
      'run-a'
    );
    expect(f.saved).toHaveLength(2);
    expect(f.saved[1].content).toBe('Hello world');
    expect(f.saved[1].additional_kwargs.stream_partial).toBeUndefined();
    expect(f.saved[1].additional_kwargs.flexcrew_model).toBe('openai:original-model');
    f.journal.close();
  });
  it('flushes partial text on stop and cancels subsequent timer writes', () => {
    vi.useFakeTimers();
    const f = fixture();
    f.journal.callbacks.handleLLMNewToken('Partial response', {}, 'run-a');
    f.journal.flush();
    expect(f.saved[1].content).toBe('Partial response');
    f.journal.close();
    const count = f.writes.mock.calls.length;
    vi.runAllTimers();
    expect(f.writes).toHaveBeenCalledTimes(count);
  });
  it('retains finished assistant and real tool results alongside a failing partial response', () => {
    const f = fixture();
    const ai = new AIMessage({
      content: 'Checking page',
      tool_calls: [{ id: 'call-1', name: 'read_url', args: {} }],
    });
    f.journal.callbacks.handleLLMEnd({ generations: [[{ message: ai }]] }, 'run-a');
    f.journal.callbacks.handleLLMNewToken('Found two', {}, 'run-b');
    const tool = new ToolMessage({ content: 'actual rows', tool_call_id: 'call-1' });
    const merged = f.journal.merge([new HumanMessage('Extract'), ai, tool]);
    expect(merged).toHaveLength(4);
    expect(merged[2]).toBe(tool);
    expect(merged[3].content).toBe('Found two');
    f.journal.close();
  });
  it('does not duplicate a completed response already in the checkpoint', () => {
    const f = fixture();
    const ai = new AIMessage('Done');
    f.journal.callbacks.handleLLMEnd({ generations: [[{ message: ai }]] }, 'run-a');
    expect(f.journal.merge([new HumanMessage('Extract'), ai])).toHaveLength(2);
    f.journal.close();
  });
});
