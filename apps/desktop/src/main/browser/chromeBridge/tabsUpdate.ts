import type { ChromeBridgeTab } from '@flexcrew/core/types/browserProfiles.js';
import type { ChromeControlRequest } from './chromeControl.js';

/** Upper bound on tabs accepted from one `tabs_update` frame. */
export const MAX_BRIDGE_TABS = 500;
const MAX_TITLE_LENGTH = 1_000;
const MAX_URL_LENGTH = 4_000;

/*
 * Hand-written rather than zod: `zod` is not a direct dependency of the desktop
 * app (pnpm does not hoist it), and these few bounds do not justify adding one.
 */

const isPositiveInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

const isBoundedString = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max;

/** Validate one tab reported by the extension; returns undefined when it is malformed. */
function parseTab(raw: unknown): ChromeBridgeTab | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const tab = raw as Record<string, unknown>;
  if (!isPositiveInt(tab.id) || !isPositiveInt(tab.windowId)) return undefined;
  if (!isBoundedString(tab.title, MAX_TITLE_LENGTH) || !isBoundedString(tab.url, MAX_URL_LENGTH)) {
    return undefined;
  }
  if (typeof tab.active !== 'boolean') return undefined;
  if (tab.groupId !== undefined && !(Number.isInteger(tab.groupId) && (tab.groupId as number) >= 0)) {
    return undefined;
  }
  if (tab.inFlexCrewGroup !== undefined && typeof tab.inFlexCrewGroup !== 'boolean') return undefined;
  return {
    id: tab.id,
    windowId: tab.windowId,
    title: tab.title,
    url: tab.url,
    active: tab.active,
    ...(tab.groupId !== undefined ? { groupId: tab.groupId as number } : {}),
    ...(tab.inFlexCrewGroup !== undefined ? { inFlexCrewGroup: tab.inFlexCrewGroup as boolean } : {}),
  };
}

/**
 * Validate a tab list from the extension (a `tabs_update` frame or a `list_tabs`
 * reply). The whole list is rejected when any tab is malformed or the list is
 * too long, so a buggy or hostile peer cannot inject partial state.
 */
export function parseBridgeTabs(raw: unknown): ChromeBridgeTab[] | undefined {
  if (!Array.isArray(raw) || raw.length > MAX_BRIDGE_TABS) return undefined;
  const tabs: ChromeBridgeTab[] = [];
  for (const item of raw) {
    const tab = parseTab(item);
    if (!tab) return undefined;
    tabs.push(tab);
  }
  return tabs;
}

/** True when a decoded frame claims to be an unsolicited `tabs_update` push. */
export function isTabsUpdateFrame(frame: unknown): frame is { type: 'tabs_update'; tabs?: unknown } {
  return Boolean(frame) && typeof frame === 'object' && (frame as { type?: unknown }).type === 'tabs_update';
}

/** Read an unsolicited `control_request` push (a button in the agent's Chrome tab); anything else is undefined. */
export function parseControlRequest(frame: unknown): ChromeControlRequest | undefined {
  if (!frame || typeof frame !== 'object') return undefined;
  const { type, request } = frame as { type?: unknown; request?: unknown };
  return type === 'control_request' && (request === 'take' || request === 'give-back') ? request : undefined;
}
