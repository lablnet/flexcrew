import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFORT, effortMenu, effortPreference } from './effortMenu.js';

describe('effortMenu', () => {
  it('is hidden for a model without an effort control', () => {
    expect(effortMenu('anthropic:claude-haiku-4-5', 'high')).toBeNull();
    expect(effortMenu('ollama:llama3', null)).toBeNull();
  });

  it('offers Default and the levels the model accepts', () => {
    const menu = effortMenu('anthropic:claude-sonnet-4-6', null)!;
    expect(menu.options.map(option => option.value)).toEqual([DEFAULT_EFFORT, 'low', 'medium', 'high', 'max']);
    expect(menu.value).toBe(DEFAULT_EFFORT);
  });

  it('shows the level the request really carries', () => {
    expect(effortMenu('anthropic:claude-opus-5-5', 'xhigh')!.value).toBe('xhigh');
    expect(effortMenu('openai:gpt-5.5', 'max')!.value).toBe('high');
  });
});

describe('effortPreference', () => {
  it('saves Default as no preference and a level as itself', () => {
    expect(effortPreference(DEFAULT_EFFORT)).toBeNull();
    expect(effortPreference('low')).toBe('low');
  });
});
