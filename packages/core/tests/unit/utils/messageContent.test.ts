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

  it('leaves out image and file parts of a message with attachments', () => {
    const parts = [
      { type: 'text', text: 'what is this' },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
      { type: 'image', source: { type: 'base64', data: 'AAAA' } },
      { type: 'file', file: { filename: 'a.pdf' } },
    ];
    expect(extractTextContent(parts)).toBe('what is this');
  });

  it('never turns a parts list into "[object Object]"', () => {
    expect(extractTextContent([{ type: 'image_url', image_url: { url: 'x' } }])).toBe('');
  });

  it('handles empty or null values', () => {
    expect(extractTextContent(null)).toBe('');
    expect(extractTextContent(undefined)).toBe('');
    expect(extractTextContent('')).toBe('');
  });
});

