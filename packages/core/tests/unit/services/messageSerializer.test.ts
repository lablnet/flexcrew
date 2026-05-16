import { describe, it, expect, vi } from 'vitest';
import { HumanMessage, AIMessage, ToolMessage, SystemMessage } from '@langchain/core/messages';
import { serializeMessages, deserializeMessages } from '../../../src/services/session/messageSerializer.js';

describe('messageSerializer', () => {
  it('serializes message types and content', () => {
    const messages = [
      new HumanMessage({ content: 'hello' }),
      new AIMessage({ content: 'hi', tool_calls: [{ id: '1', name: 'read', args: {} }] }),
      new ToolMessage({ content: 'result', tool_call_id: '1' }),
      new SystemMessage({ content: 'system prompt' }),
    ];

    const serialized = serializeMessages(messages);
    expect(serialized).toHaveLength(4);
    expect(serialized[0].type).toBe('human');
    expect(serialized[1].type).toBe('ai');
    expect(serialized[1].tool_calls).toHaveLength(1);
    expect(serialized[2].type).toBe('tool');
    expect(serialized[2].tool_call_id).toBe('1');
    expect(serialized[3].type).toBe('system');
  });

  it('round-trips messages through deserialize', () => {
    const original = [
      new HumanMessage({ content: 'question' }),
      new AIMessage({ content: 'answer' }),
    ];
    const restored = deserializeMessages(serializeMessages(original));

    expect(restored).toHaveLength(2);
    expect(restored[0].getType()).toBe('human');
    expect(restored[0].content).toBe('question');
    expect(restored[1].getType()).toBe('ai');
    expect(restored[1].content).toBe('answer');
  });

  it('restores AI tool_calls on deserialize', () => {
    const ai = new AIMessage({
      content: '',
      tool_calls: [{ id: 'tc-1', name: 'write_file', args: { path: 'a.ts' } }],
    });
    const [restored] = deserializeMessages(serializeMessages([ai]));

    expect(restored.getType()).toBe('ai');
    expect((restored as AIMessage).tool_calls).toHaveLength(1);
    expect((restored as AIMessage).tool_calls![0].name).toBe('write_file');
  });
  it('restores structured calls without the misleading package-upgrade warning', () => {
    const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
    try {
      const [restored]=deserializeMessages([{
        type:'ai',content:'',
        tool_calls:[{id:'tc-1',name:'datahub_browser',args:{action:'snapshot'}}],
        additional_kwargs:{tool_calls:[{id:'tc-1',type:'function',function:{name:'datahub_browser',arguments:'{"action":"snapshot"}'}}]},
      }]);
      expect((restored as AIMessage).tool_calls?.[0].name).toBe('datahub_browser');
      expect(warn).not.toHaveBeenCalled();
    } finally {warn.mockRestore();}
  });

});