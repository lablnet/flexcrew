import '@xterm/xterm/css/xterm.css';
import { useXterm } from '../../hooks/useXterm.js';
import { MONO_FONT_STACK } from '../../lib/displayPrefs.js';

/** An interactive terminal tab. All behaviour is in `useXterm`; this is only its themed container. */
export function XtermView({ tabId, initialOutput }: { tabId: string; initialOutput: string }) {
  const containerRef = useXterm(tabId, initialOutput);
  return (
    <div ref={containerRef} data-terminal-tab={tabId} aria-label="Terminal"
      className="min-h-0 flex-1 overflow-hidden bg-surface-code px-3 py-1 text-white"
      style={{ fontSize: 'var(--code-font-size, 12px)', fontFamily: MONO_FONT_STACK }} />
  );
}
