/**
 * Whether the window's chat has finished starting (the renderer's first `agent:init`). A
 * `flexcrew://` link that arrives while the app is launching must wait for it: opening a chat before
 * the app has loaded its own would race the start-up and be overwritten by it.
 */
export function createReadiness(options: { fallbackMs: number; setTimer?: (action: () => void, ms: number) => unknown }) {
  let ready = false;
  const waiting: Array<() => void> = [];
  const finish = () => {
    if (ready) return;
    ready = true;
    for (const callback of waiting.splice(0)) callback();
  };
  return {
    /** Run `callback` once the chat has started, or after `fallbackMs` when it never does (so a link is not lost for ever). */
    whenReady(callback: () => void): void {
      if (ready) { callback(); return; }
      if (waiting.length === 0) (options.setTimer ?? ((action, ms) => { const handle = setTimeout(action, ms); handle.unref(); return handle; }))(finish, options.fallbackMs);
      waiting.push(callback);
    },
    markReady: finish,
    isReady: () => ready,
  };
}

export const agentReadiness = createReadiness({ fallbackMs: 20_000 });
