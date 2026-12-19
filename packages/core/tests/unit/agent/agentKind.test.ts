import { describe, expect, it } from 'vitest';
import { isCodeOrCoworkAgent } from '../../../src/agent/agentKind.js';

describe('isCodeOrCoworkAgent', () => {
  it('is true for Code and Cowork, by role or by mode', () => {
    expect(isCodeOrCoworkAgent({ role: 'coding', agentMode: undefined })).toBe(true);
    expect(isCodeOrCoworkAgent({ role: 'cowork', agentMode: undefined })).toBe(true);
    expect(isCodeOrCoworkAgent({ role: undefined, agentMode: 'build' })).toBe(true);
    expect(isCodeOrCoworkAgent({ role: undefined, agentMode: 'cowork' })).toBe(true);
  });
  it('is false for every other kind of agent', () => {
    expect(isCodeOrCoworkAgent({ role: 'chat', agentMode: 'chat' })).toBe(false);
    expect(isCodeOrCoworkAgent({ role: 'review', agentMode: 'design' })).toBe(false);
    expect(isCodeOrCoworkAgent({ role: undefined, agentMode: undefined })).toBe(false);
  });
});
