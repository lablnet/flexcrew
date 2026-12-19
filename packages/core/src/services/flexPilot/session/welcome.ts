/**
 * Flex Pilot's first-run introduction: what it does, where screenshots go before any leave this
 * computer, what is still missing with the way to fix each, and a practice run that only plans.
 * Pure and free of Node imports; the bar shows it and the host opens the settings it names.
 */

import { PILOT_NAME } from '../product.js';
import type { PilotReadiness, ReadinessItem } from './readiness.js';

/** The practice task: planned only (Plan only mode), so nothing on the screen is touched. */
export const PRACTICE_TASK = 'Show the steps to open a new note in Notes';

/** Where a readiness problem is fixed: a page of the OS settings, or FlexCrew's own Settings. */
export type FixTarget = 'screen-recording' | 'accessibility' | 'flex-pilot-settings';

/** The OS settings pages the host may open, by fix target: a fixed list, nothing from a window. */
export const MAC_PRIVACY_PAGES: Readonly<Record<Exclude<FixTarget, 'flex-pilot-settings'>, string>> = {
  'screen-recording': 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
};

export function isFixTarget(value: unknown): value is FixTarget {
  return value === 'screen-recording' || value === 'accessibility' || value === 'flex-pilot-settings';
}

/** Where `item` is fixed, when there is a place to open for it on `platform`. */
export function fixTargetOf(item: ReadinessItem, platform: string): FixTarget | null {
  if (item.ok) return null;
  if (item.id === 'model') return 'flex-pilot-settings';
  if (platform !== 'darwin') return null;
  if (item.id === 'screen') return 'screen-recording';
  if (item.id === 'accessibility') return 'accessibility';
  return null;
}

export interface WelcomeView {
  /** What leaves this computer, and where to, before anything does. */
  destination: string;
  /** What is missing, each with its fix and where to fix it. */
  missing: { id: string; label: string; fix?: string; target: FixTarget | null }[];
  /** The practice run can start: a model that can see is set up. */
  canPractice: boolean;
}

export function welcomeView(readiness: PilotReadiness | null, platform: string, memoryOn: boolean): WelcomeView {
  const recipient = readiness?.recipient ?? null;
  const memory = memoryOn ? ' Your recent tasks go with each task too, while memory is on in Settings.' : '';
  const destination = recipient
    ? `When it works, screenshots of the app it works in and your task are sent to ${recipient}, the model chosen for ${PILOT_NAME}.${memory} Nothing is sent until you start a task.`
    : `When it works, screenshots of the app it works in and your task are sent to the model you choose for ${PILOT_NAME}.${memory} Nothing is sent until you start a task.`;
  const missing = (readiness?.items ?? []).filter((item) => !item.ok).map((item) => ({ id: item.id, label: item.label, fix: item.fix, target: fixTargetOf(item, platform) }));
  return { destination, missing, canPractice: recipient !== null };
}
