import type { EffortLevel } from '@flexcrew/core/types/core.js';
import { EFFORT_LABELS, effectiveEffort, supportedEffortLevels } from '@flexcrew/core/services/llm/effort.js';

/** The menu value for "let the model decide" (no effort sent). */
export const DEFAULT_EFFORT = 'default';

export interface EffortOption {
  value: EffortLevel | typeof DEFAULT_EFFORT;
  label: string;
  description?: string;
}

const DESCRIPTIONS: Record<EffortLevel, string> = {
  low: 'Quick answers, fewest tokens',
  medium: 'Balanced',
  high: 'Thinks things through',
  xhigh: 'For hard coding and agent work',
  max: 'Most thorough, most tokens',
};

/**
 * What the composer's effort menu shows for `model`: nothing when the model has no effort control
 * (the menu is hidden), otherwise "Default" and the levels it accepts. The selected value is the
 * level the request will really carry, so a saved Max shows as High on a model without Max.
 */
export function effortMenu(model: string, saved: EffortLevel | null | undefined): { options: EffortOption[]; value: EffortOption['value'] } | null {
  const levels = supportedEffortLevels(model);
  if (!levels.length) return null;
  return {
    options: [
      { value: DEFAULT_EFFORT, label: 'Default effort', description: 'The model decides' },
      ...levels.map(level => ({ value: level, label: `${EFFORT_LABELS[level]} effort`, description: DESCRIPTIONS[level] })),
    ],
    value: effectiveEffort(model, saved ?? undefined) ?? DEFAULT_EFFORT,
  };
}

/** The preference value to save for a menu choice. */
export function effortPreference(value: string): EffortLevel | null {
  return value === DEFAULT_EFFORT ? null : (value as EffortLevel);
}
