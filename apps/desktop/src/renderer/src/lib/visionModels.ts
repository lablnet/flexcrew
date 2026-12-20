/**
 * Which of the models Settings offers can look at screenshots. Pure: the Flex Pilot model field
 * suggests only those, and says so when the one typed cannot see (Flex Pilot refuses it then).
 */

import { parseVoiceModelId, supportsVisionModel } from '@flexcrew/core/services/voice/voiceModels.js';

/** Whether `modelId` (`provider:model`) can read images; empty means "use the default". */
export function canSeeScreen(modelId: string): boolean {
  const { provider, name } = parseVoiceModelId(modelId);
  return provider !== null && supportsVisionModel(provider, name);
}

/** The choices whose model can read images. */
export function visionChoices<T extends { id: string }>(choices: readonly T[]): T[] {
  return choices.filter((choice) => canSeeScreen(choice.id));
}

/** What to say about the Flex Pilot model typed in Settings, or null when nothing needs saying. */
export function pilotModelNote(value: string): string | null {
  const id = value.trim();
  if (!id) return null;
  return canSeeScreen(id) ? null : `${id} cannot see the screen, so Flex Pilot would refuse to start with it. Choose one from the list.`;
}
