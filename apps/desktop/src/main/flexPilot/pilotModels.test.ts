import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PILOT_USAGE_KEY } from '@flexcrew/core/services/flexPilot/product.js';

const state = vi.hoisted(() => ({
  preferences: { flexPilotModel: '', privateMode: false, chatTokenLimit: 10, chatCostLimitUsd: 0.01, dailyTokenLimit: null as number | null, dailyCostLimitUsd: null as number | null },
  defaultModel: 'openai:gpt-5',
  offered: ['openai:gpt-5', 'anthropic:claude-sonnet-5-5'],
  today: { tokens: 0, usd: 0 },
  scopes: [] as string[],
  created: [] as string[],
}));

vi.mock('../settings/settingsService.js', () => ({
  desktopSettings: {
    store: { read: () => ({ preferences: state.preferences }) },
    agentConfig: () => ({ model: state.defaultModel, offeredModels: state.offered }),
  },
}));
vi.mock('../desktopPaths.js', () => ({ getDesktopAppRoot: () => '/app' }));
vi.mock('../agentHost/sessionRuntimes.js', async () => {
  const real = await vi.importActual<typeof import('../agentHost/sessionRuntimes.js')>('../agentHost/sessionRuntimes.js');
  return {
    limitsFromPreferences: real.limitsFromPreferences,
    todayUsage: () => state.today,
    sessionRuntimes: () => ({ for: (key: string) => (state.scopes.push(key), { scope: { key } }) }),
  };
});
vi.mock('@flexcrew/core/agent/scope.js', () => ({ withAgentScope: (_scope: unknown, start: () => unknown) => start() }));
vi.mock('@flexcrew/core/llm/factory.js', () => ({
  createChatModel: (_config: unknown, model: string) => {
    state.created.push(model);
    return {
      stream: async function* () { yield { content: 'done "ok"' }; },
      invoke: async () => ({ content: '0.9' }),
    };
  },
}));

const { pilotChecker, pilotPlannerModel } = await import('./pilotModels.js');

async function plan(): Promise<string> {
  const model = pilotPlannerModel();
  let text = '';
  for await (const chunk of model!.stream({ system: 's', text: 't', images: [] } as never, new AbortController().signal)) text += chunk;
  return text;
}

describe("Flex Pilot's own model", () => {
  beforeEach(() => {
    state.preferences = { ...state.preferences, flexPilotModel: '', privateMode: false, dailyTokenLimit: null, dailyCostLimitUsd: null };
    state.defaultModel = 'openai:gpt-5';
    state.today = { tokens: 0, usd: 0 };
    state.scopes = [];
    state.created = [];
  });

  it('plans with the default model from Settings, with no chat involved, and counts the call as its own', async () => {
    expect(pilotPlannerModel()?.name).toBe('openai:gpt-5');
    expect(await plan()).toBe('done "ok"');
    expect(state.scopes).toEqual([PILOT_USAGE_KEY]);
  });

  it('uses the model named for Flex Pilot when Settings offers it, for planning and checking alike', () => {
    state.preferences.flexPilotModel = 'anthropic:claude-sonnet-5-5';
    expect(pilotPlannerModel()?.name).toBe('anthropic:claude-sonnet-5-5');
    expect(pilotChecker()?.name).toBe('anthropic:claude-sonnet-5-5');
    state.preferences.flexPilotModel = 'other:model';
    expect(pilotPlannerModel()?.name).toBe('openai:gpt-5');
  });

  it('has no model while Settings has none set up', () => {
    state.defaultModel = 'openai:setup-required';
    expect(pilotPlannerModel()).toBeNull();
    expect(pilotChecker()).toBeNull();
  });

  it("ends a call at today's limit instead of waiting, and ignores the per-chat limits", async () => {
    state.today = { tokens: 1000, usd: 1 };
    expect(await plan()).toBe('done "ok"');
    state.preferences.dailyCostLimitUsd = 1;
    await expect(plan()).rejects.toThrow("today's limit of $1.00 is reached");
    await expect(pilotChecker()!.ask({ system: 's', user: 'u', images: [] } as never, new AbortController().signal)).rejects.toThrow('today');
  });
});
