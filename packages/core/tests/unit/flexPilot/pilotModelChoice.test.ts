import { describe, expect, it } from 'vitest';
import { choosePilotModel } from '../../../src/services/flexPilot/index.js';

describe("Flex Pilot's model", () => {
  const offered = ['openai:gpt-5', 'anthropic:claude-sonnet-5-5'];

  it("is the chat's own unless another enabled model is named", () => {
    expect(choosePilotModel({ chatModel: 'openai:gpt-5', offered })).toEqual({ model: 'openai:gpt-5' });
    expect(choosePilotModel({ chatModel: 'openai:gpt-5', chosen: ' ', offered })).toEqual({ model: 'openai:gpt-5' });
    expect(choosePilotModel({ chatModel: 'openai:gpt-5', chosen: 'anthropic:claude-sonnet-5-5', offered })).toEqual({ model: 'anthropic:claude-sonnet-5-5' });
  });

  it('never follows a model Settings does not offer, or any in private mode', () => {
    expect(choosePilotModel({ chatModel: 'openai:gpt-5', chosen: 'evil:model', offered })).toMatchObject({ model: 'openai:gpt-5', note: expect.stringContaining('not one of your enabled models') });
    expect(choosePilotModel({ chatModel: 'openai:gpt-5', chosen: 'anthropic:claude-sonnet-5-5' })).toMatchObject({ model: 'openai:gpt-5' });
    expect(choosePilotModel({ chatModel: 'openai:gpt-5', chosen: 'anthropic:claude-sonnet-5-5', offered, privateMode: true })).toMatchObject({ model: 'openai:gpt-5', note: expect.stringContaining('private mode') });
  });
});
