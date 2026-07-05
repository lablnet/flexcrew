import { describe, expect, it } from 'vitest';
import type { DesignDocument } from '@flexcrew/core/types/design.js';
import { codeItBlockedReason, designSummaryLine, hasDesignContent } from './designHandoff.js';

const el = { id: 'a', type: 'button' as const, x: 0, y: 0, width: 10, height: 10 };
const doc = (elements: DesignDocument['artboards'][number]['elements'], count = 1): DesignDocument => ({
  version: 1,
  name: 'n',
  updatedAt: '',
  artboards: Array.from({ length: count }, (_, i) => ({ id: `ab${i}`, name: `A${i}`, width: 1, height: 1, background: '#fff', elements })),
});

describe('design handoff rules', () => {
  it('needs content and an idle agent', () => {
    expect(hasDesignContent(null)).toBe(false);
    expect(codeItBlockedReason(doc([]), false)).toMatch(/Design something/);
    expect(codeItBlockedReason(doc([el]), true)).toMatch(/Wait/);
    expect(codeItBlockedReason(doc([el]), false)).toBeNull();
  });

  it('summarises screens, links and animations', () => {
    const rich = doc([{ ...el, interactions: [{ trigger: 'click', action: 'back' }], animation: { preset: 'pop' } }], 2);
    expect(designSummaryLine(rich)).toBe('2 screens · 2 links · 2 animations');
    expect(designSummaryLine(doc([el]))).toBe('1 screen');
  });
});
