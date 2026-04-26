import { describe, it, expect, beforeEach } from 'vitest';
import { setQAHandler, getQAHandler } from '../../../src/services/agent/qa.js';

describe('qa handler registry', () => {
  beforeEach(() => {
    setQAHandler(null as any);
  });

  it('stores and retrieves the QA handler', () => {
    const handler = {
      askMultipleChoice: async () => 'a',
      askText: async () => 'answer',
    };
    setQAHandler(handler);
    expect(getQAHandler()).toBe(handler);
  });

  it('returns null when no handler is registered', () => {
    expect(getQAHandler()).toBeNull();
  });
});