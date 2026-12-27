/**
 * Connection to FlexCrew Desktop through the Native Messaging host
 * (`com.flexcrew.browser_bridge`). Owns the port, the connected/error state and
 * automatic reconnection; request handling is injected by the caller.
 */

const NATIVE_HOST_NAME = 'com.flexcrew.browser_bridge';
const RECONNECT_DELAY_MS = 3000;

let nativePort = null;
let desktopConnected = false;
let lastError = '';
let handlers = { onRequest: () => {}, onConnected: () => {}, onDisconnected: () => {} };

export function isDesktopConnected() {
  return desktopConnected;
}

export function getLastError() {
  return lastError;
}

async function persistStatus() {
  try {
    await chrome.storage.session.set({
      flexcrewBridgeStatus: {
        connected: desktopConnected,
        lastError,
        updatedAt: Date.now(),
      },
    });
  } catch {
    // Ignore when storage.session is unavailable
  }
}

/** Send a message to the desktop; a failed post surfaces through onDisconnect. */
export function sendNative(payload) {
  if (!nativePort) return;
  try {
    nativePort.postMessage(payload);
  } catch {
    // Will trigger onDisconnect
  }
}

/**
 * Set the callbacks for incoming requests and for a (re)established or lost desktop
 * connection. Call before connectNative.
 */
export function setNativeHandlers(next) {
  handlers = { ...handlers, ...next };
}

/** Open the native port if it is not already open; retries on failure. */
export function connectNative() {
  if (nativePort) return;
  try {
    nativePort = chrome.runtime.connectNative(NATIVE_HOST_NAME);
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    desktopConnected = false;
    void persistStatus();
    setTimeout(connectNative, RECONNECT_DELAY_MS);
    return;
  }

  nativePort.onMessage.addListener((message) => {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'bridge_status') {
      // The host reports connected only after the desktop accepted its token.
      desktopConnected = Boolean(message.connected);
      lastError = message.reason || '';
      void persistStatus();
      if (desktopConnected) handlers.onConnected();
      else handlers.onDisconnected();
      return;
    }
    if (typeof message.id === 'string' && typeof message.action === 'string') {
      handlers.onRequest(message);
    }
  });

  nativePort.onDisconnect.addListener(() => {
    const err = chrome.runtime.lastError?.message || 'Native host disconnected';
    nativePort = null;
    desktopConnected = false;
    lastError = err;
    void persistStatus();
    handlers.onDisconnected();
    setTimeout(connectNative, RECONNECT_DELAY_MS);
  });
}

/** Drop the current port and connect again (popup "Reconnect"). */
export function reconnectNative() {
  if (nativePort) {
    try {
      nativePort.disconnect();
    } catch {
      // Already disconnected
    }
    nativePort = null;
    // Disconnecting ourselves does not call onDisconnect.
    handlers.onDisconnected();
  }
  connectNative();
}
