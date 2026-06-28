/**
 * Tabs the extension opened for the agent. They are closed when the agent's turn
 * finishes; tabs the user opened (or dragged into the group) are never closed.
 * Kept in session storage because MV3 service workers stop when idle.
 *
 * Every read-modify-write of the stored list runs through one promise queue, so
 * concurrent events (a tab opened while another closes, cleanup racing onRemoved)
 * never overwrite each other's update.
 */

const STORAGE_KEY = 'flexcrewAgentTabs';

let queue = Promise.resolve();

/** Run `mutate(set)` on the stored id set, serialized with every other update. */
function updateAgentTabs(mutate) {
  const run = queue.then(async () => {
    const tabs = await readAgentTabs();
    const result = await mutate(tabs);
    await writeAgentTabs(tabs);
    return result;
  });
  // Keep the queue alive after a failure; the caller still sees the rejection.
  queue = run.catch(() => {});
  return run;
}

async function readAgentTabs() {
  try {
    const stored = (await chrome.storage.session.get(STORAGE_KEY))[STORAGE_KEY];
    return new Set(Array.isArray(stored) ? stored : []);
  } catch {
    return new Set();
  }
}

async function writeAgentTabs(tabs) {
  try {
    await chrome.storage.session.set({ [STORAGE_KEY]: [...tabs] });
  } catch {
    // storage.session unavailable
  }
}

/** Remember a tab the agent opened so it is closed at the end of the turn. */
export function rememberAgentTab(tabId) {
  return updateAgentTabs((tabs) => {
    tabs.add(tabId);
  });
}

/** Forget a tab that was closed (by anyone). */
export function forgetAgentTab(tabId) {
  return updateAgentTabs((tabs) => {
    tabs.delete(tabId);
  });
}

/** Close every still-open tab the agent opened, then forget them. Returns how many closed. */
export function closeAgentTabs() {
  return updateAgentTabs(async (tabs) => {
    let closed = 0;
    for (const tabId of tabs) {
      try {
        await chrome.tabs.remove(tabId);
        closed++;
      } catch {
        // Already closed by the user.
      }
    }
    tabs.clear();
    return closed;
  });
}
