import { useCallback, useState } from 'react';

export const ONBOARDING_STEPS = ['welcome', 'connect', 'preferences', 'try'] as const;
export type OnboardingStep = typeof ONBOARDING_STEPS[number];

/** Step navigation for the first-run flow. Clamped so it can never leave the known steps. */
export function useOnboardingSteps() {
  const [index, setIndex] = useState(0);
  const next = useCallback(() => setIndex(i => Math.min(i + 1, ONBOARDING_STEPS.length - 1)), []);
  const back = useCallback(() => setIndex(i => Math.max(i - 1, 0)), []);
  return { step: ONBOARDING_STEPS[index]!, index, total: ONBOARDING_STEPS.length, next, back };
}
