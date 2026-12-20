import { describe, expect, it } from 'vitest';
import { canSeeScreen, pilotModelNote, visionChoices } from './visionModels.js';

describe('models that can see the screen', () => {
  it('keeps only choices whose model reads images', () => {
    const choices = [{ id: 'openai:gpt-5', label: 'GPT-5' }, { id: 'openai:text-embedding-3-small', label: 'Embedding' }];
    expect(visionChoices(choices).map((c) => c.id)).toEqual(['openai:gpt-5']);
    expect(canSeeScreen('no-provider')).toBe(false);
  });

  it('says when the typed Flex Pilot model cannot see, and nothing for the default', () => {
    expect(pilotModelNote('')).toBeNull();
    expect(pilotModelNote('openai:gpt-5')).toBeNull();
    expect(pilotModelNote('openai:text-embedding-3-small')).toMatch(/cannot see the screen/);
  });
});
