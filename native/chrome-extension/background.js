/**
 * FlexCrew Browser Bridge — Manifest V3 Background Service Worker.
 *
 * Connects to FlexCrew Desktop via Chrome Native Messaging, manages a dedicated
 * "FlexCrew" tab group, and executes supervised browser actions directly inside
 * the user's logged-in Chromium profile. This file wires events and dispatches
 * bridge requests; the work lives in ./lib/.
 *
 * MV3 requires event listeners to be registered synchronously during the first
 * evaluation of the worker, so every listener is added at top level below.
 */

import { closeAgentTabs, forgetAgentTab, rememberAgentTab } from './lib/agentTabs.js';
import * as control from './lib/control.js';
import {
  ensureDebuggerAttached,
  isCollecting,
  readConsole,
  readNetwork,
  registerDevtoolsListeners,
  stopCollecting,
} from './lib/devtools.js';
import {
  connectNative,
  getLastError,
  isDesktopConnected,
  reconnectNative,
  sendNative,
  setNativeHandlers,
} from './lib/nativePort.js';
import * as page from './lib/pageActions.js';
import {
  assertHttpUrl,
  cachedFlexCrewGroupId,
  ensureFlexCrewGroup,
  getFlexCrewGroupId,
  listFormattedTabs,
  requireApprovedAgentTab,
  resolveAgentTab,
  waitForTabLoad,
} from './lib/tabs.js';

const NAVIGATION_TIMEOUT_MS = 15000;

async function publishTabs() {
  if (!isDesktopConnected()) return;
  try {
    sendNative({ type: 'tabs_update', tabs: await listFormattedTabs() });
  } catch {
    // Ignore transient query errors
  }
}

/** Navigate the agent's tab, or open a new grouped tab rather than taking over the user's. */
async function navigate(req) {
  const url = assertHttpUrl(req.url);
  let tab = await resolveAgentTab(req.tabId);
  if (tab) {
    await control.useTab(tab.id);
    await control.label(tab.id, 'Opening page');
    // Listen before navigating so a fast load cannot complete unseen.
    const loaded = waitForTabLoad(tab.id, NAVIGATION_TIMEOUT_MS);
    await chrome.tabs.update(tab.id, { url, active: true });
    await loaded;
  } else {
    tab = await chrome.tabs.create({ url, active: true });
    await rememberAgentTab(tab.id);
    try {
      await ensureFlexCrewGroup(tab.id);
    } catch (err) {
      await chrome.tabs.remove(tab.id).catch(() => {});
      throw err;
    }
    await control.useTab(tab.id);
    // The new tab may have finished loading while it was being grouped.
    await waitForTabLoad(tab.id, NAVIGATION_TIMEOUT_MS, { alreadyLoadedCounts: true });
  }
  const refreshed = await chrome.tabs.get(tab.id);
  return { tabId: tab.id, url: refreshed.url || url, title: refreshed.title || '' };
}

/** What the agent's cursor says during an action. Click and fill say it once the cursor has arrived. */
const ACTION_LABELS = {
  snapshot: 'Reading page',
  scroll: 'Scrolling',
  back: 'Going back',
  read_console: 'Reading console',
  read_network: 'Reading network',
  click: 'Clicking',
  fill: 'Typing',
};

/** The approved tab for a page action, with the control layer on it and the cursor where the agent acts. */
async function agentTabFor(req) {
  const { id } = await requireApprovedAgentTab(req);
  await control.useTab(id);
  const text = ACTION_LABELS[req.action];
  if (req.action === 'click' || req.action === 'fill') await control.pointAt(id, page.refSelector(req), text);
  else if (text) await control.label(id, text);
  // Showing the cursor took a moment, in which the tab may have moved to a page nobody approved.
  return requireApprovedAgentTab(req);
}

/** Map one bridge action to its implementation and return the reply data. */
async function runAction(req) {
  switch (req.action) {
    case 'ping':
      return { pong: true, version: chrome.runtime.getManifest().version };
    case 'list_tabs':
      return { tabs: await listFormattedTabs() };
    case 'create_tab': {
      const url = req.url ? assertHttpUrl(req.url) : 'about:blank';
      const created = await chrome.tabs.create({ url, active: true });
      if (created.id) {
        await rememberAgentTab(created.id);
        await ensureFlexCrewGroup(created.id);
      }
      return { tabId: created.id, url: created.url || url };
    }
    case 'select_tab': {
      if (typeof req.tabId !== 'number') throw new Error('tabId is required.');
      const updated = await chrome.tabs.update(req.tabId, { active: true });
      if (updated.windowId) await chrome.windows.update(updated.windowId, { focused: true });
      return { tabId: updated.id, url: updated.url || '' };
    }
    case 'close_tab':
      if (typeof req.tabId !== 'number') throw new Error('tabId is required.');
      await chrome.tabs.remove(req.tabId);
      return { closed: req.tabId };
    case 'group_tabs': {
      // Explicitly hands one user-chosen tab to the agent; never guesses a tab.
      if (typeof req.tabId !== 'number') throw new Error('tabId is required.');
      const groupId = await ensureFlexCrewGroup(req.tabId);
      return { groupId, tabId: req.tabId };
    }
    case 'close_agent_tabs':
      return { closed: await closeAgentTabs() };
    case 'set_control':
      await control.setControl(req.owner);
      return { owner: req.owner };
    case 'agent_tab': {
      const tab = await resolveAgentTab(req.tabId);
      return tab ? { tabId: tab.id, url: tab.url || '', title: tab.title || '' } : {};
    }
    case 'navigate':
      return navigate(req);
    case 'back': {
      const tab = await agentTabFor(req);
      await chrome.tabs.goBack(tab.id);
      return { tabId: tab.id };
    }
    case 'screenshot':
      return page.screenshot(await agentTabFor(req));
    case 'snapshot':
      return page.snapshot(await agentTabFor(req));
    case 'click':
      return page.click(await agentTabFor(req), req);
    case 'fill':
      return page.fill(await agentTabFor(req), req);
    case 'scroll':
      return page.scroll(await agentTabFor(req), req);
    case 'read_console': {
      const tab = await agentTabFor(req);
      await ensureDebuggerAttached(tab.id).catch(() => {});
      return { entries: readConsole(tab.id, req.limit || 50) };
    }
    case 'read_network': {
      const tab = await agentTabFor(req);
      await ensureDebuggerAttached(tab.id).catch(() => {});
      return { entries: readNetwork(tab.id, req.limit || 50) };
    }
    default:
      throw new Error(`Unsupported bridge action: ${req.action}`);
  }
}

async function handleBridgeRequest(req) {
  try {
    sendNative({ id: req.id, ok: true, data: await runAction(req) });
  } catch (err) {
    sendNative({
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

registerDevtoolsListeners();
control.registerControlListeners(sendNative);

const lastOriginByTab = new Map();

chrome.tabs.onRemoved.addListener((tabId) => {
  lastOriginByTab.delete(tabId);
  void forgetAgentTab(tabId);
  control.releaseTab(tabId);
  void stopCollecting(tabId);
  void publishTabs();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  // Clear debugger buffers on cross-origin navigation so logs from a disallowed origin cannot leak.
  if (changeInfo.url) {
    try {
      const nextOrigin = new URL(changeInfo.url).origin;
      const prevOrigin = lastOriginByTab.get(tabId);
      if (prevOrigin && prevOrigin !== nextOrigin && isCollecting(tabId)) {
        void stopCollecting(tabId);
      }
      lastOriginByTab.set(tabId, nextOrigin);
    } catch {
      if (isCollecting(tabId)) void stopCollecting(tabId);
    }
  }
  // A tab dragged out of the FlexCrew group is the user's again: stop inspecting and covering it.
  if (changeInfo.groupId !== undefined) {
    void getFlexCrewGroupId().then(async () => {
      // Asked again rather than taken from the event: a new tab is reported before its group has a name.
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (!tab || tab.groupId === cachedFlexCrewGroupId()) return;
      control.releaseTab(tabId);
      if (isCollecting(tabId)) void stopCollecting(tabId);
    });
  }
  if (changeInfo.status) control.tabChanged(tabId);
  if (
    changeInfo.status === 'complete' ||
    changeInfo.title ||
    changeInfo.url ||
    changeInfo.groupId !== undefined
  ) {
    void publishTabs();
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'get_status') {
    void listFormattedTabs()
      .then((tabs) => {
        sendResponse({
          connected: isDesktopConnected(),
          lastError: getLastError(),
          flexcrewGroupId: cachedFlexCrewGroupId(),
          tabCount: tabs.length,
          groupedCount: tabs.filter((t) => t.inFlexCrewGroup).length,
        });
      })
      .catch((err) => {
        sendResponse({
          connected: isDesktopConnected(),
          lastError: err instanceof Error ? err.message : String(err),
        });
      });
    return true;
  }
  if (msg?.type === 'reconnect') {
    reconnectNative();
    sendResponse({ reconnecting: true });
    return false;
  }
  return false;
});

setNativeHandlers({
  onRequest: (req) => void handleBridgeRequest(req),
  onConnected: () => void publishTabs(),
  // Without the desktop nobody can give control back, so the user's page is freed at once.
  onDisconnected: () => void control.setControl('none'),
});
connectNative();
