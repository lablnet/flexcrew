import { describe, expect, it } from 'vitest';
import { researchAvailable } from './research.js';

describe('researchAvailable', () => {
  it('offers Research in Chat, Code and Cowork, never while a schedule run is shown', () => {
    expect(researchAvailable('chat', false)).toBe(true);
    expect(researchAvailable('build', false)).toBe(true);
    expect(researchAvailable('cowork', false)).toBe(true);
    expect(researchAvailable('design', false)).toBe(false);
    expect(researchAvailable(undefined, false)).toBe(false);
    expect(researchAvailable('chat', true)).toBe(false);
  });
});
