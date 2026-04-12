import { describe, it, expect } from 'vitest';
import { getModelDisplayName } from '../../../src/llm/factory.js';

describe('getModelDisplayName', () => {
  it('prefers model property', () => {
    const llm = { model: 'gpt-4o', constructor: { name: 'ChatOpenAI' } };
    expect(getModelDisplayName(llm as any)).toBe('gpt-4o');
  });

  it('falls back to modelName', () => {
    const llm = { modelName: 'claude-3-5-sonnet', constructor: { name: 'ChatAnthropic' } };
    expect(getModelDisplayName(llm as any)).toBe('claude-3-5-sonnet');
  });

  it('uses constructor name as last resort', () => {
    class FakeModel {}
    expect(getModelDisplayName(new FakeModel() as any)).toBe('FakeModel');
  });
});