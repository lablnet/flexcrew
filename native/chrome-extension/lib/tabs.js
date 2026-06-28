/**
 * The "FlexCrew" tab group and the tabs the agent may act on. Agent actions are
 * confined to tabs in this group; the user's other tabs are never targeted.
 */

export const FLEXCREW_GROUP_TITLE = 'FlexCrew';

let flexcrewGroupId = null;

/** Last known group id (may be stale; use getFlexCrewGroupId for a live check). */
export function cachedFlexCrewGroupId() {
  return flexcrewGroupId;
}

/**
 * Only http(s) pages may be opened or navigated to by the agent: file:, chrome:,
 * javascript: and data: URLs could read local files or run script. The desktop app
 * checks this too; this is the extension's own line of defense.
 */
export function assertHttpUrl(raw) {
  let parsed;
  try {
    parsed = new URL(String(raw));
  } catch {
    throw new Error('A valid http(s) URL is required.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Only http(s) URLs without embedded credentials can be opened.');
  }
  return parsed.href;
}

/**
 * Return the live FlexCrew tab group id, or null when there is none.
 * MV3 service workers are stopped when idle, so the id is also kept in
 * session storage and, failing that, recovered by the group's title.
 */
export async function getFlexCrewGroupId() {
  const isLive = async (id) => {
    if (typeof id !== 'number') return false;
    try {
      await chrome.tabGroups.get(id);
      return true;
    } catch {
      return false;
    }
  };
  if (await isLive(flexcrewGroupId)) return flexcrewGroupId;
  try {
    const stored = (await chrome.storage.session.get('flexcrewGroupId')).flexcrewGroupId;
    if (await isLive(stored)) {
      flexcrewGroupId = stored;
      return stored;
    }
  } catch {
    // storage.session unavailable
  }
  const [byTitle] = await chrome.tabGroups.query({ title: FLEXCREW_GROUP_TITLE });
  flexcrewGroupId = byTitle ? byTitle.id : null;
  return flexcrewGroupId;
}

/** Add a tab to the FlexCrew group (creating the group if needed). Throws on failure. */
export async function ensureFlexCrewGroup(tabId) {
  const existing = await getFlexCrewGroupId();
  const groupId = await chrome.tabs.group(
    existing !== null ? { groupId: existing, tabIds: [tabId] } : { tabIds: [tabId] }
  );
  flexcrewGroupId = groupId;
  await chrome.tabGroups.update(groupId, { title: FLEXCREW_GROUP_TITLE, color: 'blue' });
  try {
    await chrome.storage.session.set({ flexcrewGroupId: groupId });
  } catch {
    // storage.session unavailable
  }
  return groupId;
}

/** All tabs in the shape FlexCrew Desktop expects (`ChromeBridgeTab`). */
export async function listFormattedTabs() {
  const tabs = await chrome.tabs.query({});
  const groupId = await getFlexCrewGroupId();
  return tabs
    .filter((t) => typeof t.id === 'number')
    .map((t) => ({
      id: t.id,
      windowId: t.windowId,
      title: t.title || '',
      url: t.url || '',
      active: Boolean(t.active),
      groupId: typeof t.groupId === 'number' && t.groupId >= 0 ? t.groupId : undefined,
      inFlexCrewGroup: groupId !== null && t.groupId === groupId,
    }));
}

/**
 * Resolve the tab the agent may act on. Without an explicit id, prefer the
 * group's active tab, then its most recently used tab.
 */
export async function resolveAgentTab(requestedTabId) {
  const groupId = await getFlexCrewGroupId();
  if (groupId === null) return null;
  if (typeof requestedTabId === 'number') {
    const tab = await chrome.tabs.get(requestedTabId).catch(() => null);
    if (!tab || tab.groupId !== groupId) {
      throw new Error('That tab is not in the FlexCrew tab group, so the agent cannot use it.');
    }
    return tab;
  }
  const grouped = await chrome.tabs.query({ groupId });
  if (grouped.length === 0) return null;
  return (
    grouped.find((t) => t.active) ??
    grouped.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0]
  );
}

/**
 * Resolve the agent tab for a page action and confirm it still shows the URL the
 * desktop app approved under Site Permissions.
 */
export async function requireApprovedAgentTab(req) {
  if (typeof req.tabId !== 'number' || typeof req.expectedUrl !== 'string') {
    throw new Error('tabId and expectedUrl are required for page actions.');
  }
  const tab = await resolveAgentTab(req.tabId);
  if (!tab) throw new Error('No FlexCrew tab is open. Navigate to a URL first.');
  if ((tab.url || '') !== req.expectedUrl) {
    throw new Error('The tab navigated before the action ran. Retry the action.');
  }
  return tab;
}

/**
 * Resolve when the tab finishes loading, or after `timeoutMs` regardless.
 * With `alreadyLoadedCounts`, a tab that is already complete resolves at once;
 * this covers a new tab that finished loading before the listener was added.
 * Leave it off when waiting for a navigation that has not started yet, since
 * the tab still reports the previous page as complete.
 */
export function waitForTabLoad(tabId, timeoutMs, { alreadyLoadedCounts = false } = {}) {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    function listener(updatedId, info) {
      if (updatedId === tabId && info.status === 'complete') finish();
    }
    chrome.tabs.onUpdated.addListener(listener);
    if (alreadyLoadedCounts) {
      chrome.tabs
        .get(tabId)
        .then((tab) => {
          if (tab.status === 'complete') finish();
        })
        .catch(() => {});
    }
  });
}
