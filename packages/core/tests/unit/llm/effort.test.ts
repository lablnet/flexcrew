import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  anthropicEffortOptions, cliEffortArgs, effectiveEffort, openAIEffortOptions, supportedEffortLevels,
} from '../../../src/services/llm/effort.js';
import { createChatModel } from '../../../src/llm/factory.js';
import { DEFAULT_AGENT_CONFIG } from '../../../src/agent/constants.js';

describe('supportedEffortLevels', () => {
  it('gives current Claude models the full range and older ones what their API accepts', () => {
    expect(supportedEffortLevels('anthropic:claude-opus-5-5')).toEqual(['low', 'medium', 'high', 'xhigh', 'max']);
    expect(supportedEffortLevels('anthropic:claude-fable-5-2')).toContain('xhigh');
    expect(supportedEffortLevels('anthropic:claude-sonnet-4-6')).toEqual(['low', 'medium', 'high', 'max']);
    expect(supportedEffortLevels('anthropic:claude-opus-4-5-20251101')).toEqual(['low', 'medium', 'high']);
    expect(supportedEffortLevels('anthropic:claude-haiku-4-5-20251001')).toEqual([]);
    expect(supportedEffortLevels('anthropic:claude-3-5-sonnet-20241022')).toEqual([]);
  });

  it('gives OpenAI reasoning models low to high and chat models nothing', () => {
    expect(supportedEffortLevels('openai:gpt-5.5')).toEqual(['low', 'medium', 'high']);
    expect(supportedEffortLevels('openai:o4-mini')).toEqual(['low', 'medium', 'high']);
    expect(supportedEffortLevels('openai:gpt-4o')).toEqual([]);
  });

  it('gives Claude Code the full range, and providers without a control nothing', () => {
    expect(supportedEffortLevels('claude-cli:sonnet')).toHaveLength(5);
    for (const model of ['codex-cli:default', 'google:gemini-3.5-flash', 'ollama:llama3', 'compatible:x']) {
      expect(supportedEffortLevels(model)).toEqual([]);
    }
  });
});

describe('effectiveEffort', () => {
  it('sends a supported level as it is and a missing one as the nearest lower level', () => {
    expect(effectiveEffort('anthropic:claude-opus-5-5', 'xhigh')).toBe('xhigh');
    expect(effectiveEffort('anthropic:claude-sonnet-4-6', 'xhigh')).toBe('high');
    expect(effectiveEffort('openai:gpt-5.5', 'max')).toBe('high');
    expect(effectiveEffort('anthropic:claude-haiku-4-5', 'high')).toBeUndefined();
    expect(effectiveEffort('anthropic:claude-opus-5-5', undefined)).toBeUndefined();
  });
});

describe('request options', () => {
  it('sets Anthropic effort, and adaptive thinking only where the model does not think by default', () => {
    expect(anthropicEffortOptions('claude-opus-5-5', 'low')).toEqual({ outputConfig: { effort: 'low' } });
    expect(anthropicEffortOptions('claude-opus-4-8', 'high')).toEqual({ outputConfig: { effort: 'high' }, thinking: { type: 'adaptive' } });
    expect(anthropicEffortOptions('claude-opus-4-5', 'max')).toEqual({ outputConfig: { effort: 'high' } });
    expect(anthropicEffortOptions('claude-haiku-4-5', 'max')).toEqual({});
    expect(anthropicEffortOptions('claude-opus-5-5', undefined)).toEqual({});
  });

  it('sets OpenAI reasoning effort only on reasoning models', () => {
    expect(openAIEffortOptions('gpt-5.5', 'medium')).toEqual({ reasoning: { effort: 'medium' } });
    expect(openAIEffortOptions('gpt-4o', 'medium')).toEqual({});
  });

  it('passes --effort to Claude Code only', () => {
    expect(cliEffortArgs('claude-cli', 'xhigh')).toEqual(['--effort', 'xhigh']);
    expect(cliEffortArgs('codex-cli', 'high')).toEqual([]);
    expect(cliEffortArgs('claude-cli', undefined)).toEqual([]);
  });
});

describe('createChatModel with effort', () => {
  // A placeholder key: the model is only built and inspected, never called.
  beforeEach(() => { vi.stubEnv('ANTHROPIC_API_KEY', 'sk-ant-test-placeholder'); });
  afterEach(() => { vi.unstubAllEnvs(); });

  const build =(model: string, effort?: 'low' | 'high' | 'max') =>
    createChatModel({ ...DEFAULT_AGENT_CONFIG, model, effort, temperature: 0.3 } as never) as unknown as Record<string, unknown>;

  it('puts effort on a Claude model and leaves temperature alone', () => {
    const model = build('anthropic:claude-opus-5-5', 'low');
    expect(model.outputConfig).toEqual({ effort: 'low' });
    expect(model.thinking).not.toEqual({ type: 'adaptive' });
  });

  it('drops temperature when effort turns on thinking for a model that otherwise accepts it', () => {
    const model = build('anthropic:claude-opus-4-8', 'high');
    expect(model.thinking).toEqual({ type: 'adaptive' });
    expect(model.temperature).not.toBe(0.3);
  });

  it('changes nothing for a model without effort', () => {
    const model = build('anthropic:claude-haiku-4-5', 'max');
    expect(model.outputConfig).toBeUndefined();
  });
});
