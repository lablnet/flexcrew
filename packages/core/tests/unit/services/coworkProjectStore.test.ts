import { describe, expect, it } from 'vitest';
import {
  coworkSessionName,
  isCoworkSessionName,
  projectIdFromCoworkSession,
} from '../../../src/types/cowork.js';

describe('coworkProjectStore session helpers', () => {
  it('maps project id to a dedicated session name', () => {
    expect(coworkSessionName('proj-abc')).toBe('cowork-proj-abc');
  });

  it('detects cowork sessions', () => {
    expect(isCoworkSessionName('cowork-proj-abc')).toBe(true);
    expect(isCoworkSessionName('session-1')).toBe(false);
  });

  it('extracts project id from cowork session', () => {
    expect(projectIdFromCoworkSession('cowork-proj-abc')).toBe('proj-abc');
    expect(projectIdFromCoworkSession('session-1')).toBeNull();
  });
});