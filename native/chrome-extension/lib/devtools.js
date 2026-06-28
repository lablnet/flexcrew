/**
 * Console and network capture for agent tabs via chrome.debugger.
 *
 * The debugger is attached only on demand (read_console / read_network) and only
 * to FlexCrew-group tabs. It is detached, and its buffers dropped, as soon as the
 * tab closes or leaves the group, so the user's own tabs are never inspected.
 */

const MAX_LOG_ENTRIES = 100;
/** Bound on in-flight requests tracked per tab to recover method/URL for later events. */
const MAX_TRACKED_REQUESTS = 500;

const consoleByTab = new Map();
const networkByTab = new Map();
/** tabId -> Map(requestId -> { method, url }) from Network.requestWillBeSent. */
const requestsByTab = new Map();
const attachedTabs = new Set();

function pushBounded(map, tabId, entry) {
  const list = map.get(tabId) || [];
  list.push(entry);
  if (list.length > MAX_LOG_ENTRIES) list.shift();
  map.set(tabId, list);
}

function trackRequest(tabId, requestId, info) {
  let requests = requestsByTab.get(tabId);
  if (!requests) {
    requests = new Map();
    requestsByTab.set(tabId, requests);
  }
  requests.set(requestId, info);
  // Maps iterate in insertion order, so the first key is the oldest request.
  if (requests.size > MAX_TRACKED_REQUESTS) requests.delete(requests.keys().next().value);
}

function takeRequest(tabId, requestId) {
  const requests = requestsByTab.get(tabId);
  const info = requests?.get(requestId);
  requests?.delete(requestId);
  return info;
}

/** Attach the debugger to a tab (idempotent) and enable console/network events. */
export async function ensureDebuggerAttached(tabId) {
  if (attachedTabs.has(tabId)) return;
  await chrome.debugger.attach({ tabId }, '1.3');
  attachedTabs.add(tabId);
  await chrome.debugger.sendCommand({ tabId }, 'Runtime.enable').catch(() => {});
  await chrome.debugger.sendCommand({ tabId }, 'Network.enable').catch(() => {});
}

/** Stop collecting for a tab: detach the debugger (if attached) and drop its buffers. */
export async function stopCollecting(tabId) {
  const wasAttached = attachedTabs.delete(tabId);
  consoleByTab.delete(tabId);
  networkByTab.delete(tabId);
  requestsByTab.delete(tabId);
  if (wasAttached) {
    await chrome.debugger.detach({ tabId }).catch(() => {
      // Tab already gone or debugger already detached.
    });
  }
}

/** True when the debugger is currently attached to the tab. */
export function isCollecting(tabId) {
  return attachedTabs.has(tabId);
}

export function readConsole(tabId, limit) {
  return (consoleByTab.get(tabId) || []).slice(-limit);
}

export function readNetwork(tabId, limit) {
  return (networkByTab.get(tabId) || []).slice(-limit);
}

function onDebuggerEvent(source, method, params) {
  const tabId = source.tabId;
  if (typeof tabId !== 'number' || !attachedTabs.has(tabId) || !params) return;
  if (method === 'Runtime.consoleAPICalled') {
    const args = Array.isArray(params.args)
      ? params.args.map((a) => a.value ?? a.description ?? '').join(' ')
      : '';
    pushBounded(consoleByTab, tabId, {
      level: params.type || 'log',
      text: String(args).slice(0, 1000),
      timestamp: Date.now(),
    });
  } else if (method === 'Network.requestWillBeSent' && params.request) {
    trackRequest(tabId, params.requestId, {
      method: String(params.request.method || 'GET'),
      url: String(params.request.url || ''),
    });
  } else if (method === 'Network.responseReceived' && params.response) {
    const tracked = requestsByTab.get(tabId)?.get(params.requestId);
    pushBounded(networkByTab, tabId, {
      url: String(params.response.url || tracked?.url || '').slice(0, 1000),
      method: tracked?.method || 'GET',
      status: params.response.status,
      type: params.type,
      timestamp: Date.now(),
    });
  } else if (method === 'Network.loadingFinished') {
    takeRequest(tabId, params.requestId);
  } else if (method === 'Network.loadingFailed') {
    const tracked = takeRequest(tabId, params.requestId);
    pushBounded(networkByTab, tabId, {
      url: String(tracked?.url || '').slice(0, 1000),
      method: tracked?.method || 'GET',
      failed: true,
      errorText: String(params.errorText || 'Network failure'),
      type: params.type,
      timestamp: Date.now(),
    });
  }
}

function onDebuggerDetach(source) {
  if (typeof source.tabId === 'number') {
    // Detached externally (DevTools opened, user cancelled the banner): stop collecting.
    void stopCollecting(source.tabId);
  }
}

/** Register chrome.debugger listeners; call once at service worker start. */
export function registerDevtoolsListeners() {
  chrome.debugger.onEvent.addListener(onDebuggerEvent);
  chrome.debugger.onDetach.addListener(onDebuggerDetach);
}
