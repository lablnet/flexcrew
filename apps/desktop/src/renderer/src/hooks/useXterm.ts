import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';

/** Colours for the terminal, read from the themed element it sits in (never hard-coded). */
function themeFrom(element: HTMLElement) {
  // The element's own window: a terminal popped out into a window of its own has that window's styles.
  const style = (element.ownerDocument.defaultView ?? window).getComputedStyle(element);
  return { background: style.backgroundColor, foreground: style.color, cursor: style.color, selectionBackground: style.getPropertyValue('--terminal-selection').trim() || undefined };
}

/**
 * Binds an xterm.js terminal to one interactive tab of the host's terminal: shows what the shell
 * prints, sends keystrokes to it, and keeps the shell's idea of the window size in step with the
 * element. `initialOutput` is what the tab had printed before this view mounted.
 */
export function useXterm(tabId: string, initialOutput: string) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  // Read once, on mount: later output arrives as events.
  const initial = useRef(initialOutput);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // The terminal may be drawn in a window of its own: measure and observe with that document's window.
    const view = container.ownerDocument.defaultView ?? window;
    const terminal = new Terminal({
      cursorBlink: true,
      convertEol: false,
      scrollback: 5000,
      fontFamily: view.getComputedStyle(container).fontFamily,
      fontSize: Number.parseFloat(view.getComputedStyle(container).fontSize) || 12,
      theme: themeFrom(container),
      allowProposedApi: false,
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(container);
    if (initial.current) terminal.write(initial.current);

    let lastSize = '';
    const syncSize = () => {
      // A hidden drawer has no size; fitting then would report a 0x0 terminal.
      if (container.offsetParent === null || container.clientWidth === 0) return;
      try {
        fit.fit();
      } catch {
        return;
      }
      const size = `${terminal.cols}x${terminal.rows}`;
      if (size === lastSize || terminal.cols < 2 || terminal.rows < 2) return;
      lastSize = size;
      void window.agentApi.terminalResize(tabId, terminal.cols, terminal.rows).catch(() => { /* the tab was closed */ });
    };
    syncSize();
    const observer = new view.ResizeObserver(syncSize);
    observer.observe(container);
    // A theme change (light/dark, a custom theme) changes the root's attributes; the terminal follows it.
    const themeObserver = new view.MutationObserver(() => {
      terminal.options.theme = themeFrom(container);
      // The display size and code font change the same way; the grid is measured again with the new font.
      const style = view.getComputedStyle(container);
      terminal.options.fontFamily = style.fontFamily;
      terminal.options.fontSize = Number.parseFloat(style.fontSize) || 12;
      syncSize();
    });
    themeObserver.observe(container.ownerDocument.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });

    const offEvents = window.agentApi.onTerminalEvent(event => {
      if (event.kind === 'output' && event.tabId === tabId) terminal.write(event.data);
    });
    const typing = terminal.onData(data => {
      void window.agentApi.terminalInput(tabId, data).catch(() => { /* the shell has ended */ });
    });
    terminal.focus();

    return () => {
      observer.disconnect();
      themeObserver.disconnect();
      offEvents();
      typing.dispose();
      terminal.dispose();
    };
  }, [tabId]);

  return containerRef;
}
