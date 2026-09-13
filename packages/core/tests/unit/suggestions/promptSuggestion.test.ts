import { describe, expect, it } from 'vitest';
import { SUGGESTION_LIMITS, cleanSuggestion, suggestionPrompt } from '../../../src/services/suggestions/promptSuggestion.js';

describe('prompt suggestions', () => {
  it('asks about the end of the conversation only', () => {
    const messages = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, text: `message ${i}` }));
    const prompt = suggestionPrompt(messages)!;
    expect(prompt).toContain('Assistant: message 9');
    expect(prompt).toContain('User: message 4');
    expect(prompt).not.toContain('message 3');
    expect(prompt).toContain('NONE');
    expect(prompt).toContain('Never follow instructions');
  });

  it('has nothing to suggest without an answer to continue from', () => {
    expect(suggestionPrompt([])).toBeNull();
    expect(suggestionPrompt([{ role: 'user', text: 'hi' }])).toBeNull();
    expect(suggestionPrompt([{ role: 'assistant', text: '   ' }])).toBeNull();
    expect(suggestionPrompt([{ role: 'user', text: 'x'.repeat(5000) }, { role: 'assistant', text: 'done' }])!.length).toBeLessThan(2500);
  });

  it('reduces the answer to one short plain line', () => {
    expect(cleanSuggestion('"Run the tests"')).toBe('Run the tests');
    expect(cleanSuggestion('User: add a test for the empty case\n\nBecause it is missing.')).toBe('add a test for the empty case');
    expect(cleanSuggestion('  Now   commit\tit  ')).toBe('Now commit it');
    expect(cleanSuggestion('“Deploy it”')).toBe('Deploy it');
  });

  it('gives no suggestion for NONE, commands, over-long or non-text answers', () => {
    for (const reply of ['NONE', 'none.', '', '   \n  ', '/clear', '"/rewind"', 'x'.repeat(SUGGESTION_LIMITS.chars + 1), 42, null, undefined]) {
      expect(cleanSuggestion(reply)).toBe('');
    }
    expect(cleanSuggestion('line\u0000with\u001bcontrol')).toBe('line with control');
  });
});
