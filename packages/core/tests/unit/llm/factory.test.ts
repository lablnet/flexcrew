import { describe, it, expect } from 'vitest';
import { getModelDisplayName, anthropicSupportsTemperature } from '../../../src/llm/factory.js';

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
describe('anthropicSupportsTemperature', () => {
  it('allows temperature for Claude 3.x and 4.x models', () => {
    expect(anthropicSupportsTemperature('claude-3-5-sonnet-20241022')).toBe(true);
    expect(anthropicSupportsTemperature('claude-sonnet-4-6')).toBe(true);
    expect(anthropicSupportsTemperature('claude-opus-4-1')).toBe(true);
  });

  it('omits temperature for Fable and Claude 5 models', () => {
    expect(anthropicSupportsTemperature('claude-fable-5')).toBe(false);
    expect(anthropicSupportsTemperature('claude-fable-5-2')).toBe(false);
    expect(anthropicSupportsTemperature('claude-sonnet-5-5')).toBe(false);
    expect(anthropicSupportsTemperature('claude-opus-5-5')).toBe(false);
    expect(anthropicSupportsTemperature('claude-haiku-5-5')).toBe(false);
  });
});
