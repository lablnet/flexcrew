import { ChevronDown, PanelRightOpen, Plus, Square, TerminalSquare, X } from 'lucide-react';
import { useTerminalController } from '../../contexts/TerminalContext.js';
import { useTerminalDrawer } from '../../hooks/useTerminalDrawer.js';
import type { TerminalController } from '../../hooks/useTerminal.js';
import { canOpenShellTab } from '../../lib/terminal/terminalView.js';
import { MONO_FONT_STACK } from '../../lib/displayPrefs.js';
import { XtermView } from './XtermView.js';
import { PaneWindowButton } from '../dock/PaneWindowButton.js';

const iconButton = 'inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-subtle transition hover:bg-white/[0.08] hover:text-white';

interface DrawerProps {
  terminal: TerminalController;
  canOpenShell: boolean;
  /** Shown as a pane in the dock: fills its panel instead of a fixed-height strip. */
  docked?: boolean;
  onDock?: () => void;
  onUndock?: () => void;
  /** Move the pane to a window of its own, or back (docked panes only). */
  onPopOut?: () => void;
  onDockBack?: () => void;
}

function Drawer({ terminal, canOpenShell, docked, onDock, onUndock, onPopOut, onDockBack }: DrawerProps) {
  const drawer = useTerminalDrawer(terminal);
  const { view } = terminal;
  return (
    <section aria-label="Terminal" data-docked={docked ? 'true' : undefined} className={docked ? 'flex h-full min-h-0 flex-col bg-surface-code' : 'flex h-60 shrink-0 flex-col border-t border-white/[0.08] bg-surface-code'}>
      <div className="flex items-center gap-1 border-b border-white/[0.06] px-2 py-1">
        <TerminalSquare className="h-3.5 w-3.5 shrink-0 text-subtle" />
        <div role="tablist" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {view.tabs.map(tab => (
            <div key={tab.id} className={`flex shrink-0 items-center rounded-md ${tab.id === view.activeId ? 'bg-white/[0.08] text-white' : 'text-subtle'}`}>
              <button type="button" role="tab" aria-selected={tab.id === view.activeId} onClick={() => terminal.select(tab.id)}
                className="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent px-2 py-1 text-2xs text-inherit">
                {tab.running && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden />}
                {tab.title}
              </button>
              <button type="button" aria-label={`Close ${tab.title}`} title="Close tab (stops its command)" onClick={() => void terminal.closeTab(tab.id)}
                className="mr-0.5 inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-subtle hover:bg-white/[0.1] hover:text-white">
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          {canOpenShellTab(view.tabs, canOpenShell) && (
            <button type="button" onClick={() => void terminal.openTab()} title="New terminal tab" aria-label="New terminal tab" className={iconButton}>
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <span className="shrink-0 px-1 text-2xs text-subtle">{drawer.status}</span>
        {drawer.active?.running && (
          <button type="button" onClick={() => void terminal.stop(drawer.active!.id)}
            title={drawer.active.interactive ? 'Interrupt the running command (Ctrl+C)' : 'Stop the running command'} aria-label="Stop the running command" className={iconButton}>
            <Square className="h-3 w-3 fill-current" />
          </button>
        )}
        {!docked && onDock && (
          <button type="button" onClick={onDock} title="Keep the terminal open beside the chat" aria-label="Dock terminal beside chat" className={iconButton}>
            <PanelRightOpen className="h-3.5 w-3.5" />
          </button>
        )}
        {docked && <PaneWindowButton label="terminal" onPopOut={onPopOut} onDockBack={onDockBack} />}
        {docked ? (
          <button type="button" onClick={onUndock} title="Close this pane (commands keep running; the terminal goes back under the chat)" aria-label="Close terminal pane" className={iconButton}>
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button type="button" onClick={terminal.hide} title="Hide terminal (commands keep running)" aria-label="Hide terminal" className={iconButton}>
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {drawer.active?.interactive ? (
        // A real terminal: typing, colours and full-screen programs work as usual.
        <XtermView key={drawer.active.id} tabId={drawer.active.id} initialOutput={view.output[drawer.active.id] ?? ''} />
      ) : (
        <>
        {drawer.active && (
          <p className="truncate px-3 pt-1 font-mono text-2xs text-subtle" title={drawer.active.cwd}>
            {drawer.active.target === 'vm' ? 'VM · ' : ''}{drawer.active.cwd}
          </p>
        )}
        <pre ref={drawer.outputRef} tabIndex={0} aria-live="off"
          className="m-0 min-h-0 flex-1 select-text overflow-auto whitespace-pre-wrap break-words px-3 py-1 font-mono text-white"
          style={{ fontSize: 'var(--code-font-size, 12px)', fontFamily: MONO_FONT_STACK }}>
          {drawer.text}
        </pre>
        {terminal.error && <p role="alert" className="px-3 py-1 text-2xs text-amber-300">{terminal.error}</p>}
        <form onSubmit={drawer.submit} className="flex items-center gap-2 border-t border-white/[0.06] px-3 py-1.5">
          <span className="font-mono text-2xs text-subtle" aria-hidden>{drawer.active?.running ? '›' : '$'}</span>
          <input value={drawer.line} onChange={event => drawer.setLine(event.target.value)} disabled={drawer.inputDisabled}
            placeholder={drawer.placeholder} aria-label="Terminal input" spellCheck={false} autoCapitalize="off" autoCorrect="off"
            className="min-w-0 flex-1 border-0 bg-transparent font-mono text-xs text-white outline-none placeholder:text-subtle disabled:opacity-60" />
        </form>
        </>
      )}
      {drawer.active?.interactive && terminal.error && <p role="alert" className="px-3 py-1 text-2xs text-amber-300">{terminal.error}</p>}
    </section>
  );
}

/** Bottom drawer with the open chat's terminal tabs. Renders nothing until a command has been run. */
export function TerminalDrawer() {
  const terminal = useTerminalController();
  if (!terminal?.open || terminal.docked) return null;
  return <Drawer terminal={terminal} canOpenShell={terminal.canOpenShell} onDock={terminal.dock} />;
}

/** The same terminal as a pane in the dock beside the chat. It stays there with no tabs, ready for the next command. */
export function TerminalPane({ onClose, onPopOut, onDockBack }: { onClose?: () => void; onPopOut?: () => void; onDockBack?: () => void }) {
  const terminal = useTerminalController();
  if (!terminal) return null;
  return <Drawer terminal={terminal} canOpenShell={terminal.canOpenShell} docked onUndock={onClose ?? terminal.undock} onPopOut={onPopOut} onDockBack={onDockBack} />;
}

/**
 * Small button under the composer: brings a hidden terminal back, or opens the first shell tab of
 * a Code chat. Hidden while the drawer is open and in chats that have no terminal.
 */
export function TerminalToggle() {
  const terminal = useTerminalController();
  if (!terminal || terminal.docked || terminal.open || (!terminal.hasTabs && !terminal.canOpenShell)) return null;
  const running = terminal.view.tabs.some(tab => tab.running && !tab.interactive);
  return (
    <button type="button" onClick={terminal.hasTabs ? terminal.show : () => void terminal.openTab()} title={terminal.hasTabs ? 'Show terminal' : 'Open a terminal in this chat\'s folder'}
      className="mx-auto mb-1 flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-surface-menu px-2.5 py-1 text-2xs text-subtle transition hover:bg-surface-hover hover:text-white">
      <TerminalSquare className="h-3 w-3" />Terminal{running ? ' · running' : ''}
    </button>
  );
}
