import { describe, expect, it } from 'vitest';
import { acceptsSuggestion, visibleSuggestion } from './promptSuggestion.js';

const key = (key: string, over = {}) => ({ key, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...over });
const suggestion = { sessionName: 'code-1', text: 'Run the tests' };

describe('prompt suggestion in the composer', () => {
  it('shows only in an empty, idle composer of its own chat', () => {
    expect(visibleSuggestion({ suggestion, sessionName: 'code-1', draft: '', processing: false })).toBe('Run the tests');
    expect(visibleSuggestion({ suggestion, sessionName: 'code-2', draft: '', processing: false })).toBe('');
    expect(visibleSuggestion({ suggestion, sessionName: 'code-1', draft: 'h', processing: false })).toBe('');
    expect(visibleSuggestion({ suggestion, sessionName: 'code-1', draft: '', processing: true })).toBe('');
    expect(visibleSuggestion({ suggestion: null, sessionName: 'code-1', draft: '', processing: false })).toBe('');
  });

  it('is accepted by a plain Tab only', () => {
    expect(acceptsSuggestion(key('Tab'), 'Run the tests')).toBe(true);
    expect(acceptsSuggestion(key('Tab', { shiftKey: true }), 'Run the tests')).toBe(false);
    expect(acceptsSuggestion(key('Tab', { metaKey: true }), 'Run the tests')).toBe(false);
    expect(acceptsSuggestion(key('Enter'), 'Run the tests')).toBe(false);
    expect(acceptsSuggestion(key('Tab'), '')).toBe(false);
  });
});
