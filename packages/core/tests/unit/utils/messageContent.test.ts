import { describe, it, expect } from 'vitest';
import { extractTextContent } from '../../../src/utils/messageContent.js';

describe('extractTextContent', () => {
  it('returns plain strings as-is', () => {
    expect(extractTextContent('hello world')).toBe('hello world');
  });

  it('unwraps Anthropic content block arrays', () => {
    const blocks = [
      { index: 0, type: 'text', text: '# Project Summary\n\nType: Portfolio' }
    ];
    expect(extractTextContent(blocks)).toBe('# Project Summary\n\nType: Portfolio');
  });

  it('joins multiple text blocks', () => {
    const blocks = [
      { type: 'text', text: 'First part' },
      { type: 'text', text: 'Second part' },
    ];
    expect(extractTextContent(blocks)).toBe('First part\nSecond part');
  });

  it('ignores thinking blocks', () => {
    const blocks = [
      { type: 'thinking', thinking: 'internal logic' },
      { type: 'text', text: 'final answer' },
    ];
    expect(extractTextContent(blocks)).toBe('final answer');
  });

  it('handles empty or null values', () => {
    expect(extractTextContent(null)).toBe('');
    expect(extractTextContent(undefined)).toBe('');
    expect(extractTextContent('')).toBe('');
  });
});

