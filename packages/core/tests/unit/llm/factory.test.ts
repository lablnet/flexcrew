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
    expect(anthropicMaxTokens('claude-haiku-5-5', 2000, true)).toBe(2000);
    expect(anthropicMaxTokens('claude-3-haiku', 2000, false)).toBe(2000);
  });

  it('gives current models room for thinking plus a long answer while streaming, also ones newer than the client library', () => {
    for (const model of ['claude-haiku-5-5', 'claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-4-6', 'claude-opus-4-7', 'claude-haiku-4-5', 'claude-opus-6']) {
      expect(anthropicMaxTokens(model, undefined, true)).toBe(30_000);
    }
  });

  it('stays under the SDK limit for non-streaming requests', () => {
    // Above 21,333 the SDK throws "Streaming is required" before sending anything.
    const allowance = anthropicMaxTokens('claude-haiku-5-5', undefined, false);
    expect(allowance).toBe(16_384);
    expect((60 * 60 * allowance!) / 128_000).toBeLessThanOrEqual(10 * 60);
  });

  it('leaves older models to the smaller limits the library knows', () => {
    for (const model of ['claude-3-5-haiku-20241022', 'claude-opus-4-1', 'claude-opus-4-1-20250805', 'claude-opus-4-20250514', 'claude-opus-4-5', 'claude-sonnet-4-5-20250929', 'claude-sonnet-4-0']) {
      expect(anthropicMaxTokens(model, undefined, true)).toBeUndefined();
    }
  });
});
