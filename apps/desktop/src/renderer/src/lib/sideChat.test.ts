import { describe, expect, it } from 'vitest';
import { MAX_MAIN_COMPOSER_TEXT, suggestedTaskHereAction, textForMainComposer } from './sideChat.js';

describe('textForMainComposer', () => {
  it('trims a reply and refuses nothing-to-send', () => {
    expect(textForMainComposer('  an idea\n')).toBe('an idea');
    for (const empty of ['', '   \n', undefined, null, 5]) expect(textForMainComposer(empty)).toBeNull();
  });
  it('keeps a long reply within the composer limit', () => {
    expect(textForMainComposer('x'.repeat(MAX_MAIN_COMPOSER_TEXT + 50))).toHaveLength(MAX_MAIN_COMPOSER_TEXT);
  });
});

describe('suggestedTaskHereAction', () => {
  it('hands the task to the main chat from Side Chat, and runs it here otherwise', () => {
    expect(suggestedTaskHereAction(true)).toMatchObject({ label: 'Send to main chat', done: 'Sent to the main chat' });
    expect(suggestedTaskHereAction(false)).toMatchObject({ label: 'Do it here', done: 'Sent to this chat' });
  });
});
