/**
 * Who controls the agent's tab, shown in the tab itself: the agent's cursor, a bar with Take control or
 * Give back control, and, while the agent has control, a shield that keeps the user's clicks, scrolling
 * and typing out of the page. Chrome's own address bar, tabs and menus cannot be locked.
 *
 * FlexCrew Desktop decides who has control (`set_control`); this file only shows it and passes on what
 * the user pressed. The layer in the page lives only as long as its port to this worker, so it can never
 * be left behind on the user's page when the extension stops, reloads or loses the desktop.
 */

import { forgetAgentTab } from './agentTabs.js';
import { controlLayer } from './controlLayer.js';

export const CONTROL_PORT_NAME = 'flexcrew-control';
/** How long a click waits at most for the cursor to arrive. */
const MAX_TRAVEL_MS = 400;

let owner = 'none';
/** The tab the agent last worked in. */
let agentTabId = null;

/** Run the layer's code in the tab. Pages Chrome keeps extensions out of simply show nothing. */
async function inLayer(tabId, command) {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      injectImmediately: true,
      args: [CONTROL_PORT_NAME, command],
      func: controlLayer,
    });
    return result?.result;
  } catch {
    return undefined;
  }
}

async function show() {
  if (agentTabId === null) return;
  await inLayer(agentTabId, { type: 'owner', owner });
}

/** The desktop says who has control now. */
export async function setControl(next) {
  if (!['none', 'agent', 'user'].includes(next)) throw new Error('Unknown control owner.');
  if (next === 'none' && owner === 'none') return;
  owner = next;
  // A tab the user took over is theirs to keep: it is not closed when the agent's turn ends.
  if (owner === 'user' && agentTabId !== null) await forgetAgentTab(agentTabId);
  await show();
}

/** The agent works in this tab from now on; the layer moves with it. */
export async function useTab(tabId) {
  if (agentTabId === tabId) return;
  const previous = agentTabId;
  agentTabId = tabId;
  if (owner === 'none') return;
  if (previous !== null) await inLayer(previous, { type: 'owner', owner: 'none' });
  await show();
}

/** A new document replaced the page, and the layer with it. */
export function tabChanged(tabId) {
  if (tabId === agentTabId && owner !== 'none') void show();
}

/** The tab was closed or taken out of the FlexCrew group, so it is no longer the agent's. */
export function releaseTab(tabId) {
  if (tabId !== agentTabId) return;
  agentTabId = null;
  if (owner !== 'none') void inLayer(tabId, { type: 'owner', owner: 'none' });
}

/** Say what the agent is doing, next to its cursor. */
export async function label(tabId, text) {
  if (owner === 'agent' && tabId === agentTabId) await inLayer(tabId, { type: 'label', text });
}

/** Move the cursor to an element and wait until it is there. */
export async function pointAt(tabId, selector, text) {
  if (owner !== 'agent' || tabId !== agentTabId) return;
  const travel = await inLayer(tabId, { type: 'point', selector, text });
  if (typeof travel === 'number' && travel > 0) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(MAX_TRAVEL_MS, travel)));
  }
}

/** Run `work` (taking a picture of the tab) without the layer in view: the agent must not see its own cursor. */
export async function withoutLayer(tabId, work) {
  if (owner === 'none' || tabId !== agentTabId) return work();
  await inLayer(tabId, { type: 'visible', visible: false });
  try {
    return await work();
  } finally {
    await inLayer(tabId, { type: 'visible', visible: true });
  }
}

/** Pass on the buttons in the page. Only the layer in the agent's current tab is listened to. */
export function registerControlListeners(send) {
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== CONTROL_PORT_NAME) return;
    port.onMessage.addListener((message) => {
      if (port.sender?.tab?.id !== agentTabId) return;
      if (message?.request === 'take' || message?.request === 'give-back') {
        send({ type: 'control_request', request: message.request });
      }
    });
  });
}
