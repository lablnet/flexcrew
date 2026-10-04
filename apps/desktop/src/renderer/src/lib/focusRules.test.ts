import { describe, expect, it } from 'vitest';
import { isTypingTarget, shouldTakeFocus } from './focusRules.js';

const element = (tagName: string, extra: Record<string, unknown> = {}) => ({ tagName, ...extra }) as unknown as Element;

describe('isTypingTarget', () => {
  it('treats text fields and editable regions as typing, and buttons as not', () => {
    expect(isTypingTarget(element('TEXTAREA'))).toBe(true);
    expect(isTypingTarget(element('INPUT', { type: 'text' }))).toBe(true);
    expect(isTypingTarget(element('DIV', { isContentEditable: true }))).toBe(true);
    expect(isTypingTarget(element('INPUT', { type: 'checkbox' }))).toBe(false);
    expect(isTypingTarget(element('BUTTON'))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('shouldTakeFocus', () => {
  const inside = element('BUTTON');
  const surface = { contains: (node: unknown) => node === inside } as unknown as Element;

  it('takes focus from nowhere, or from its own conversation', () => {
    expect(shouldTakeFocus(null, surface)).toBe(true);
    expect(shouldTakeFocus(element('BODY'), surface)).toBe(true);
    expect(shouldTakeFocus(inside, surface)).toBe(true);
  });

  it('leaves focus in another region or a text field alone', () => {
    expect(shouldTakeFocus(element('BUTTON'), surface)).toBe(false);
    expect(shouldTakeFocus(element('TEXTAREA'), surface)).toBe(false);
    expect(shouldTakeFocus(inside, null)).toBe(false);
  });
});
