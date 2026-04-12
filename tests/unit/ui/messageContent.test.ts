import { describe, it, expect } from 'vitest';
import {
  parseMessageContent,
  extractTextMessageContent,
} from '../../../src/ui/utils/messageContent.js';

describe('messageContent utilities', () => {
  describe('parseMessageContent', () => {
    it('handles string input', () => {
      const res = parseMessageContent('hello world');
      expect(res).toEqual({ thoughts: '', text: 'hello world' });
    });

    it('handles array input with text part only', () => {
      const res = parseMessageContent([{ type: 'text', text: 'plain text response' }]);
      expect(res).toEqual({ thoughts: '', text: 'plain text response' });
    });

    it('handles array input with thinking part only', () => {
      const res = parseMessageContent([{ type: 'thinking', thinking: 'internal logic thoughts' }]);
      expect(res).toEqual({ thoughts: 'internal logic thoughts', text: '' });
    });

    it('handles array input with mixed parts', () => {
      const res = parseMessageContent([
        { type: 'thinking', thinking: 'let me check the status first' },
        { type: 'text', text: 'status is ok' },
      ]);
      expect(res).toEqual({
        thoughts: 'let me check the status first',
        text: 'status is ok',
      });
    });

    it('ignores other unsupported parts', () => {
      const res = parseMessageContent([
        { type: 'thinking', thinking: 'thought process' },
        { type: 'unsupported', text: 'ignore me' },
        { type: 'text', text: 'real response' },
      ]);
      expect(res).toEqual({
        thoughts: 'thought process',
        text: 'real response',
      });
    });
  });

  describe('extractTextMessageContent', () => {
    it('returns formatted string for thoughts and text', () => {
      const res = extractTextMessageContent([
        { type: 'thinking', thinking: 'checking...' },
        { type: 'text', text: 'finished' },
      ]);
      expect(res).toBe('[dim]Thinking: checking...[/dim]\n\nfinished');
    });

    it('returns thoughts only if text is missing', () => {
      const res = extractTextMessageContent([{ type: 'thinking', thinking: 'thinking only' }]);
      expect(res).toBe('[dim]Thinking: thinking only[/dim]');
    });

    it('returns text only if thoughts is missing', () => {
      const res = extractTextMessageContent([{ type: 'text', text: 'text only' }]);
      expect(res).toBe('text only');
    });
  });
});
