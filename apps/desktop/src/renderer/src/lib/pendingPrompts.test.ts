import { describe, expect, it } from 'vitest';
import { NO_SURFACES, countSurface, promptPlacement, promptSurface } from './pendingPrompts.js';

const shown = countSurface(NO_SURFACES, 'chat', 1);
const context = { mounted: shown, covered: false, inCall: false, sideChatTab: null };

describe('promptPlacement', () => {
  it('shows a prompt inside the chat that asked when that chat is on screen', () => {
    expect(promptPlacement('approval', {}, context)).toBe('inline');
    expect(promptPlacement('question', {}, context)).toBe('inline');
  });

  it('falls back to a dialog when the asking conversation is not on screen', () => {
    expect(promptPlacement('approval', { sideChat: true }, context)).toBe('dialog');
    expect(promptPlacement('approval', {}, { ...context, mounted: NO_SURFACES })).toBe('dialog');
    expect(promptPlacement('question', {}, { ...context, covered: true })).toBe('dialog');
  });

  it('leaves approvals to the call view during a call, but still asks questions', () => {
    expect(promptPlacement('approval', {}, { ...context, inCall: true })).toBe('call');
    expect(promptPlacement('question', {}, { ...context, inCall: true })).toBe('dialog');
  });

  it('shows Side Chat prompts in the Side Chat panel', () => {
    const side = countSurface(NO_SURFACES, 'side-chat', 1);
    expect(promptSurface({ sideChat: true })).toBe('side-chat');
    expect(promptPlacement('question', { sideChat: true }, { ...context, mounted: side })).toBe('inline');
    expect(promptPlacement('question', {}, { ...context, mounted: side })).toBe('dialog');
  });
});

describe('Side Chat tabs', () => {
  it("shows a tab's prompt only while that tab is in front", () => {
    const side = { ...context, mounted: countSurface(NO_SURFACES, 'side-chat', 1) };
    expect(promptPlacement('approval', { sideChat: true, sideChatId: 't1' }, { ...side, sideChatTab: 't1' })).toBe('inline');
    expect(promptPlacement('approval', { sideChat: true, sideChatId: 't1' }, { ...side, sideChatTab: 't2' })).toBe('dialog');
  });
});

describe('countSurface', () => {
  it('keeps a surface mounted while a remounted view overlaps the old one, and never goes negative', () => {
    const twice = countSurface(shown, 'chat', 1);
    expect(countSurface(twice, 'chat', -1).chat).toBe(1);
    expect(countSurface(NO_SURFACES, 'chat', -1).chat).toBe(0);
  });
});
