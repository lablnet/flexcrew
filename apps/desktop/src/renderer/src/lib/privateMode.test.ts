import { describe, expect, it } from 'vitest';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { privateModeOffInput } from './privateMode.js';

const saved = { privateMode: true, privateModel: 'ollama:llama3', theme: 'dark' } as unknown as SettingsSnapshot['preferences'];

describe('private mode rail rules', () => {
  it('turns only private mode off and keeps the revision', () => {
    expect(privateModeOffInput(saved, 7)).toMatchObject({ privateMode: false, privateModel: 'ollama:llama3', theme: 'dark', revision: 7 });
  });
});
