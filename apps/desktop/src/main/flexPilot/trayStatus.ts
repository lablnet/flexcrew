import type { PilotPresence } from '@flexcrew/core/services/flexPilot/session/pilotPresence.js';

/**
 * What the menu-bar (tray) icon says about Flex Pilot. The bar closes when the user clicks
 * elsewhere, so while a task runs the icon carries a short status beside it, like a menu-bar
 * app, and a click on it reopens the bar. Pure: the adapter below only applies the result.
 */

/** The icon's tooltip when no task runs. */
export const IDLE_TRAY_TOOLTIP = 'FlexCrew: click for Flex Pilot';

/** Longest text shown beside the icon; the menu bar is shared with other apps. */
export const TRAY_TITLE_MAX = 28;

export interface TrayStatus {
  /** Text beside the icon (macOS only); empty when no task runs. */
  title: string;
  tooltip: string;
}

/** The menu-bar text for the run going on now, or the resting state when there is none. */
export function trayStatus(presence: PilotPresence | null): TrayStatus {
  if (!presence) return { title: '', tooltip: IDLE_TRAY_TOOLTIP };
  return { title: shorten(presence.activity, TRAY_TITLE_MAX), tooltip: `${presence.status}. Click to open Flex Pilot.` };
}

/** Cut to `max` characters, ending in an ellipsis when something was cut. */
function shorten(text: string, max: number): string {
  const chars = Array.from(text.trim());
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('').trimEnd()}…`;
}

/** The parts of Electron's `Tray` the status needs. */
export interface TrayLike {
  setTitle(title: string): void;
  setToolTip(tooltip: string): void;
}

/**
 * Applies Flex Pilot's status to the tray, only when it changes (the run reports every line).
 * Only macOS shows text beside a menu-bar icon; elsewhere the tooltip carries it.
 */
export function createTrayStatus(tray: TrayLike, platform: NodeJS.Platform): (presence: PilotPresence | null) => void {
  let shown: TrayStatus | null = null;
  return (presence) => {
    const next = trayStatus(presence);
    if (shown?.title === next.title && shown.tooltip === next.tooltip) return;
    if (platform === 'darwin' && shown?.title !== next.title) tray.setTitle(next.title);
    if (shown?.tooltip !== next.tooltip) tray.setToolTip(next.tooltip);
    shown = next;
  };
}
