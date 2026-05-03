import { afterEach, describe, expect, it, vi } from 'vitest';
import { getFlexCrewEnv } from '../../../src/config/env.js';

afterEach(() => vi.unstubAllEnvs());

describe('FlexCrew environment compatibility', () => {
  it('reads old settings without requiring an existing .env file to be rewritten', () => {
    vi.stubEnv('FLEXCREW_MODEL', undefined);
    vi.stubEnv('AGENTBUILD_MODEL', 'ollama:existing-model');
    expect(getFlexCrewEnv('MODEL')).toBe('ollama:existing-model');
  });

  it('gives new settings precedence, including an explicit empty value', () => {
    vi.stubEnv('AGENTBUILD_MODEL', 'ollama:existing-model');
    vi.stubEnv('FLEXCREW_MODEL', 'openai:new-model');
    expect(getFlexCrewEnv('MODEL')).toBe('openai:new-model');
    vi.stubEnv('FLEXCREW_MODEL', '');
    expect(getFlexCrewEnv('MODEL')).toBe('');
  });
});
