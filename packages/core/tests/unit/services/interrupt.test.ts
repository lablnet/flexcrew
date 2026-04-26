import { describe, it, expect, beforeEach } from 'vitest';
import {
  createRunSignal,
  abortRun,
  clearRunSignal,
  isRunAborted,
} from '../../../src/services/agent/interrupt.js';

describe('interrupt', () => {
  beforeEach(() => {
    clearRunSignal();
  });

  it('creates a fresh abort signal each run', () => {
    const first = createRunSignal();
    const second = createRunSignal();
    expect(first.aborted).toBe(true);
    expect(second.aborted).toBe(false);
  });

  it('aborts the active run signal', () => {
    const signal = createRunSignal();
    abortRun();
    expect(signal.aborted).toBe(true);
  });

  it('reports aborted state via isRunAborted', () => {
    const signal = createRunSignal();
    expect(isRunAborted(signal)).toBe(false);
    abortRun();
    expect(isRunAborted(signal)).toBe(true);
  });

  it('returns false for undefined signal', () => {
    expect(isRunAborted(undefined)).toBe(false);
  });

  it('clears signal without throwing when none exists', () => {
    expect(() => clearRunSignal()).not.toThrow();
  });
});