/**
 * Opening the Flex Pilot bar from another app (its shortcut, the menu-bar icon): the bar is aimed
 * at the app that was in front. That app is read before the bar takes focus (afterwards FlexCrew
 * would be in front), and FlexCrew itself is never the target. Kept free of Electron, tested with
 * fakes.
 */

import type { FlexPilotSummon } from '../../shared/types/flexPilotBar.js';

/** Longest app name passed to the bar; the host checks it again when a task starts. */
const MAX_APP_CHARS = 200;

export interface FlexPilotSummonDeps {
  /** The name of the app whose window has focus, or null when none can be read. */
  focusedApp(): Promise<string | null>;
  /** FlexCrew's own app names, never a target. */
  ownNames: readonly string[];
}

/** The app a summon is aimed at: the focused one, unless it is FlexCrew itself or not usable. */
export function summonTarget(focused: string | null, ownNames: readonly string[]): string | null {
  const name = focused?.trim();
  if (!name || name.length > MAX_APP_CHARS) return null;
  return ownNames.some((own) => own.toLowerCase() === name.toLowerCase()) ? null : name;
}

/** What to open the bar with: the app in front (when it can be read) and whether to listen. */
export async function readSummon(deps: FlexPilotSummonDeps, listen: boolean): Promise<FlexPilotSummon> {
  const focused = await deps.focusedApp().catch(() => null);
  return { app: summonTarget(focused, deps.ownNames), listen };
}

/** The shortcut's handler: open the bar aimed at the app in front and listen. Presses while one is handled are ignored. */
export function createFlexPilotSummon(deps: FlexPilotSummonDeps & { open(summon: FlexPilotSummon): Promise<void> | void }): () => Promise<void> {
  let busy = false;
  return async () => {
    if (busy) return;
    busy = true;
    try {
      await deps.open(await readSummon(deps, true));
    } finally {
      busy = false;
    }
  };
}
