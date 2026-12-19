import { describe, expect, it } from 'vitest';
import { choosePilotModel, pilotLimitProblem } from '../../../src/services/flexPilot/index.js';

const offered = ['openai:gpt-5', 'anthropic:claude-sonnet-5-5'];

describe('choosePilotModel', () => {
  it('is the default model unless another enabled model is named', () => {
    expect(choosePilotModel({ defaultModel: 'openai:gpt-5', offered })).toEqual({ model: 'openai:gpt-5' });
    expect(choosePilotModel({ defaultModel: 'openai:gpt-5', chosen: ' ', offered })).toEqual({ model: 'openai:gpt-5' });
    expect(choosePilotModel({ defaultModel: 'openai:gpt-5', chosen: 'anthropic:claude-sonnet-5-5', offered })).toEqual({ model: 'anthropic:claude-sonnet-5-5' });
  });

  it('never follows a name Settings does not offer, nor any name in private mode', () => {
    expect(choosePilotModel({ defaultModel: 'openai:gpt-5', chosen: 'evil:model', offered })).toMatchObject({ model: 'openai:gpt-5', note: expect.stringContaining('not one of your enabled models') });
    expect(choosePilotModel({ defaultModel: 'openai:gpt-5', chosen: 'anthropic:claude-sonnet-5-5' })).toMatchObject({ model: 'openai:gpt-5' });
    expect(choosePilotModel({ defaultModel: 'openai:gpt-5', chosen: 'anthropic:claude-sonnet-5-5', offered, privateMode: true })).toMatchObject({ model: 'openai:gpt-5', note: expect.stringContaining('private mode') });
  });

  it('has no model while Settings has none set up', () => {
    expect(choosePilotModel({ defaultModel: 'openai:setup-required', offered: [] })).toEqual({ model: null });
    expect(choosePilotModel({ defaultModel: '', offered: [] })).toEqual({ model: null });
    expect(choosePilotModel({ defaultModel: 'openai:setup-required', chosen: 'anthropic:claude-sonnet-5-5', offered })).toEqual({ model: 'anthropic:claude-sonnet-5-5' });
  });
});

describe('pilotLimitProblem', () => {
  it("counts only today's limits, never a chat's", () => {
    expect(pilotLimitProblem({ sessionTokens: 10, sessionUsd: 0.01 }, { tokens: 1e9, usd: 1e6 })).toBeNull();
    expect(pilotLimitProblem({ dayUsd: 5 }, { tokens: 0, usd: 4.99 })).toBeNull();
    expect(pilotLimitProblem({ dayUsd: 5 }, { tokens: 0, usd: 5 })).toBe("today's limit of $5.00 is reached; raise it in Settings to use Flex Pilot today");
    expect(pilotLimitProblem({ dayTokens: 50_000 }, { tokens: 60_000, usd: 0 })).toContain('50,000 tokens');
    expect(pilotLimitProblem({}, { tokens: 1e9, usd: 1e6 })).toBeNull();
  });
});
