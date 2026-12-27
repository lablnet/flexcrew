import type { BrowserEngine } from '@flexcrew/core/types/backgroundBrowser.js';

/**
 * Which browser ran an agent's browser command, said in the result itself. The engine is chosen per
 * command in Settings → Browser & network, so without this the agent can only guess, and it used to
 * tell the user "the built-in browser" after working in their Chrome.
 */
const ENGINE_NAMES: Record<BrowserEngine, string> = {
  chrome: "the user's own Chrome (a tab in the FlexCrew tab group)",
  'built-in': "FlexCrew's built-in browser",
};

/** Add `browser` to an object result. Anything else (a list, text, nothing) is returned as it was. */
export function withBrowserEngine(result: unknown, engine: BrowserEngine): unknown {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return result;
  return { ...(result as Record<string, unknown>), browser: ENGINE_NAMES[engine] };
}
