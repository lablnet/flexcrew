import type { BackgroundBrowserState } from '@flexcrew/core/types/backgroundBrowser.js';

/**
 * What the chat header shows while the agent uses the in-app browser out of view. Background work
 * must never be invisible, so there is something to show whenever a page is working off screen.
 * Once the browser pane shows the page, the pane itself is the indicator and the chip goes away.
 */
export interface BackgroundBrowserChipView {
  /** Short status in plain language. */
  label: string;
  /** Longer explanation for the tooltip. */
  detail: string;
  /** The page needs the user (sign-in, verification, or it is paused). */
  needsAttention: boolean;
}

function siteOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/** Derive the chip from the browser state; null when no page is working out of view. */
export function backgroundBrowserChip(state: BackgroundBrowserState | null): BackgroundBrowserChipView | null {
  if (!state?.open || state.inView) return null;
  const site = siteOf(state.url);
  const where = site ? ` on ${site}` : '';
  if (state.waitingForUser) {
    return {
      label: state.waitingForUser.kind === 'captcha' ? 'Browser needs you: verification' : 'Browser needs you: sign in',
      detail: `${state.waitingForUser.message} Press Show to open the browser, finish it there, then press Continue.`,
      needsAttention: true,
    };
  }
  if (state.controller === 'user') {
    return {
      label: 'Agent is waiting for the browser',
      detail: 'You took control of the page. Press Show to open it, then Give back control to let the agent continue.',
      needsAttention: true,
    };
  }
  return {
    label: state.paused ? 'Background browser paused' : 'Browser working in the background',
    detail: state.paused
      ? 'The agent\'s browser is paused. Press Show to open it, then Resume to let the agent continue.'
      : `The agent is using the browser${where} out of view. Press Show to open the Browser pane on the same page.`,
    needsAttention: state.paused,
  };
}
