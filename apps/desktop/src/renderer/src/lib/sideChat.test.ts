import { describe, expect, it } from 'vitest';
import { MAX_MAIN_COMPOSER_TEXT, MAX_SIDE_CHAT_QUOTE, canHandOver, handOverProblem, mainChatTakesFiles, quoteForSideChat, setSideChatQuestion, suggestedTaskHereAction, takeSideChatQuestion, textForMainComposer } from './sideChat.js';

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

describe('handing work to the main chat', () => {
  it('never hands over a slash command or an empty text', () => {
    expect(canHandOver('Write the tests')).toBe(true);
    expect(canHandOver('  /clear')).toBe(false);
    expect(canHandOver('   ')).toBe(false);
  });

  it('refuses a draft it cannot send whole, and says why', () => {
    expect(handOverProblem('rename it', 0, true)).toBeNull();
    expect(handOverProblem('', 1, true)).toBeNull();
    expect(handOverProblem('  ', 0, true)).toMatch(/Type something/);
    expect(handOverProblem('x'.repeat(MAX_MAIN_COMPOSER_TEXT + 1), 0, true)).toMatch(/longer than a message/);
    expect(handOverProblem('/mode cowork', 0, true)).toMatch(/Commands run in the chat/);
    expect(handOverProblem('look at this', 1, false)).toMatch(/cannot take files/);
  });

  it('knows which main chats take files', () => {
    expect(mainChatTakesFiles('build')).toBe(true);
    expect(mainChatTakesFiles('finance')).toBe(false);
  });
});

describe('quoteForSideChat', () => {
  it('quotes every line of the reply and leaves room for the question', () => {
    expect(quoteForSideChat('First line\nSecond line')).toBe('> First line\n> Second line\n\n');
  });

  it('shortens a long reply and refuses one without text', () => {
    const quote = quoteForSideChat('x'.repeat(MAX_SIDE_CHAT_QUOTE + 50))!;
    expect(quote.length).toBeLessThan(MAX_SIDE_CHAT_QUOTE + 10);
    expect(quote).toContain('…');
    expect(quoteForSideChat('   ')).toBeNull();
    expect(quoteForSideChat(42)).toBeNull();
  });
});

describe('the question waiting for Side Chat', () => {
  it('is used once', () => {
    setSideChatQuestion('> quoted\n\n');
    expect(takeSideChatQuestion()).toBe('> quoted\n\n');
    expect(takeSideChatQuestion()).toBeNull();
  });
});
