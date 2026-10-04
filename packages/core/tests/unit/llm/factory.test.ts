import { describe, it, expect } from 'vitest';
import { getModelDisplayName, anthropicSupportsTemperature, anthropicMaxTokens } from '../../../src/llm/factory.js';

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

describe('anthropicMaxTokens', () => {
  it('uses the user setting when there is one', () => {
    expect(anthropicMaxTokens('claude-haiku-5-5', 2000)).toBe(2000);
    expect(anthropicMaxTokens('claude-3-haiku', 2000)).toBe(2000);
  });

  it('gives current models room for thinking plus a long answer, also ones newer than the client library', () => {
    expect(anthropicMaxTokens('claude-haiku-5-5')).toBe(16_384);
    expect(anthropicMaxTokens('claude-fable-5-2')).toBe(16_384);
    expect(anthropicMaxTokens('claude-sonnet-4-6')).toBe(16_384);
  });

  it('leaves Claude 3 models to the smaller limits the library knows', () => {
    expect(anthropicMaxTokens('claude-3-5-haiku-20241022')).toBeUndefined();
  });
});
