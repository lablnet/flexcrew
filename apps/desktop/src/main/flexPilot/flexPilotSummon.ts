/**
 * The Flex Pilot shortcut: pressed in any app, it opens Flex Pilot aimed at that app and listens
 * for the task. The app in front is read before FlexCrew comes forward (afterwards FlexCrew would
 * be in front); FlexCrew itself is never the target. Kept free of Electron, tested with fakes.
 */

export const FLEX_PILOT_SUMMON_CHANNEL = 'flex-pilot:summon';

/** Longest app name passed to the window; the dialog checks it again like any typed name. */
const MAX_APP_CHARS = 200;

export interface FlexPilotSummonDeps {
  /** The name of the app whose window has focus, or null when none can be read. */
  focusedApp(): Promise<string | null>;
  /** FlexCrew's own app names, never a target. */
  ownNames: readonly string[];
  showWindow(): void;
  send(payload: { app: string | null; listen: true }): void;
}

/** The app a summon is aimed at: the focused one, unless it is FlexCrew itself or not usable. */
export function summonTarget(focused: string | null, ownNames: readonly string[]): string | null {
  const name = focused?.trim();
  if (!name || name.length > MAX_APP_CHARS) return null;
  return ownNames.some((own) => own.toLowerCase() === name.toLowerCase()) ? null : name;
}

/** The handler for the shortcut; presses while one is being handled are ignored. */
export function createFlexPilotSummon(deps: FlexPilotSummonDeps): () => Promise<void> {
  let busy = false;
  return async () => {
    if (busy) return;
    busy = true;
    try {
      const focused = await deps.focusedApp().catch(() => null);
      deps.showWindow();
      deps.send({ app: summonTarget(focused, deps.ownNames), listen: true });
    } finally {
      busy = false;
    }
  };
}
