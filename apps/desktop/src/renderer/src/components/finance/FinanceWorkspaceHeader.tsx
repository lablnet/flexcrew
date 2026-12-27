import type { RefObject } from 'react';
import { usePopoverMenu } from '../../hooks/usePopoverMenu.js';
import { Check,ChevronDown,Database,PanelLeft,PanelRight,Save,Trash2,Upload,Wallet } from 'lucide-react';
import type { useFinanceWorkspace } from '../../hooks/useFinanceWorkspace.js';
import { financeButton } from './styles.js';
import { SideChatLauncher } from '../sideChat/SideChatLauncher.js';

interface FinanceWorkspaceHeaderProps {
  active: boolean;
  store: Pick<ReturnType<typeof useFinanceWorkspace>, 'workspace' | 'catalog' | 'dirty' | 'select' | 'save'>;
  locked: boolean;
  importing: boolean;
  importOpen: boolean;
  importButton: RefObject<HTMLButtonElement | null>;
  workspaceRailOpen: boolean;
  contextOpen: boolean;
  onToggleWorkspaceRail(): void;
  onToggleContext(): void;
  onImport(): void;
  onShowWorkspace(): void;
  onDelete(): void;
}

export function FinanceWorkspaceHeader({
  active, store, locked, importing, importOpen, importButton, workspaceRailOpen, contextOpen,
  onToggleWorkspaceRail, onToggleContext, onImport, onShowWorkspace, onDelete,
}: FinanceWorkspaceHeaderProps) {
  const { workspace, dirty } = store;
  const { open: workspaceMenuOpen, setOpen: setWorkspaceMenuOpen, ref: workspaceMenuRef } = usePopoverMenu();

  return (
    <header className="pane-header flex min-h-[clamp(3rem,10vh,4rem)] shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3 bg-surface-sidebar">
      <div className="flex flex-[1_1_240px] items-center gap-3 min-w-0">
        <button
          type="button"
          aria-label="Toggle Finance workspaces rail"
          title={workspaceRailOpen ? 'Hide workspaces rail' : 'Show workspaces rail'}
          aria-expanded={workspaceRailOpen}
          onClick={() => {
            onToggleWorkspaceRail();
            setWorkspaceMenuOpen(false);
          }}
          className={`rounded-lg p-1.5 transition ${workspaceRailOpen ? 'bg-indigo-500/15 text-indigo-300' : 'text-zinc-400 hover:text-white'}`}
        >
          <PanelLeft size={17} />
        </button>
        <div className="flex shrink-0 items-center gap-2">
          <Wallet size={19} className="text-indigo-400 shrink-0" />
          <h1 className="m-0 text-sm font-semibold">Finance</h1>
          <span className="pane-header-label rounded-full bg-indigo-500/10 px-2 py-0.5 text-[10px] text-indigo-300">Preview</span>
        </div>

        <span className="pane-header-label text-zinc-700 select-none">/</span>

        {/* Compact workspace switcher popover */}
        <div className="relative min-w-0" ref={workspaceMenuRef}>
          <button
            type="button"
            aria-label="Select finance workspace"
            aria-expanded={workspaceMenuOpen}
            aria-haspopup="true"
            onClick={() => setWorkspaceMenuOpen(!workspaceMenuOpen)}
            title={workspace?.name}
            className="flex max-w-full items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-xs text-zinc-200 transition hover:bg-white/[0.06] hover:border-white/20 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
          >
            <Database size={13} className="text-indigo-400 shrink-0" />
            <span className="min-w-0 max-w-[150px] truncate font-medium">
              {workspace?.name || 'No workspace selected'}
            </span>
            {dirty && <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" title="Unsaved changes" />}
            <ChevronDown size={13} className={`shrink-0 text-zinc-400 transition-transform ${workspaceMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {workspaceMenuOpen && (
            <div
              role="menu"
              className="absolute left-0 top-full z-50 mt-1.5 w-72 rounded-xl border border-white/10 bg-surface-menu p-1.5 shadow-2xl backdrop-blur-md"
            >
              <div className="px-2.5 py-2 border-b border-white/[0.06]">
                <p className="m-0 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Financial Workspaces
                </p>
                <p className="mt-0.5 mb-0 text-[11px] text-zinc-400 leading-snug">
                  Each workspace represents a business dataset with its own cash records, budgets, and plans.
                </p>
              </div>

              <div className="max-h-60 overflow-y-auto py-1 space-y-0.5">
                {dirty && !workspace?.id && (
                  <div className="flex items-start gap-2 rounded-lg bg-indigo-500/10 px-2.5 py-2 text-xs">
                    <Database size={14} className="mt-0.5 shrink-0 text-indigo-400" />
                    <div className="min-w-0 flex-1">
                      <p className="m-0 font-medium text-indigo-200 truncate">{workspace?.name || 'New draft'}</p>
                      <p className="m-0 text-[10px] text-zinc-400">Unsaved draft</p>
                    </div>
                  </div>
                )}

                {store.catalog.map((entry) => {
                  const isSelected = entry.id === workspace?.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="menuitem"
                      disabled={locked || dirty}
                      onClick={() => {
                        setWorkspaceMenuOpen(false);
                        void store.select(entry.id);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition disabled:opacity-50 ${
                        isSelected
                          ? 'bg-indigo-500/15 text-indigo-200'
                          : 'text-zinc-300 hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="m-0 font-medium truncate">{entry.name}</p>
                        <p className="m-0 text-[10px] text-zinc-500">
                          {entry.currency} · {entry.recordCount} records
                          {isSelected && dirty ? ' · edited' : ''}
                        </p>
                      </div>
                      {isSelected && <Check size={14} className="text-indigo-400 shrink-0" />}
                    </button>
                  );
                })}

                {!store.catalog.length && !dirty && (
                  <div className="px-2.5 py-3 text-center">
                    <p className="m-0 text-xs text-zinc-400 font-medium">No saved workspaces</p>
                    <p className="mt-1 mb-0 text-[10px] text-zinc-500">
                      Import data to start analyzing your business
                    </p>
                  </div>
                )}
              </div>

              <div className="border-t border-white/[0.06] pt-1">
                <button
                  type="button"
                  disabled={locked || dirty || importOpen}
                  onClick={() => {
                    setWorkspaceMenuOpen(false);
                    onImport();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-indigo-300 hover:bg-indigo-500/10 disabled:opacity-50 transition"
                >
                  <Upload size={13} />
                  <span>Import new dataset…</span>
                </button>
                {workspace && (
                  <button
                    type="button"
                    onClick={() => {
                      setWorkspaceMenuOpen(false);
                      onShowWorkspace();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04] transition"
                  >
                    <Database size={13} />
                    <span>View workspace details</span>
                  </button>
                )}
                {workspace?.id && (
                  <button
                    type="button"
                    disabled={locked || dirty}
                    title={dirty ? 'Save or discard the draft first' : undefined}
                    onClick={() => {
                      setWorkspaceMenuOpen(false);
                      onDelete();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-red-300 hover:bg-red-500/10 disabled:opacity-50 transition"
                  >
                    <Trash2 size={13} />
                    <span>Delete workspace…</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {active && <SideChatLauncher />}
        {workspace && <button type="button" className={`${financeButton} ${dirty ? 'border-indigo-500/30 text-indigo-200 bg-indigo-500/10' : ''}`} aria-label="Save workspace" title="Save workspace" disabled={locked || !dirty || !workspace.name.trim()} onClick={() => void store.save()}><Save size={14} /><span className="pane-header-label">Save workspace</span></button>}
        <button type="button" ref={importButton} aria-label={importing ? 'Reading file…' : 'Import CSV / XLSX'} title="Import CSV / XLSX" className={financeButton} disabled={locked || dirty || importOpen} onClick={() => onImport()}><Upload size={14} /><span className="pane-header-label">{importing ? 'Reading file…' : 'Import CSV / XLSX'}</span></button>
        <button type="button" aria-label="Toggle Finance evidence" aria-expanded={contextOpen} onClick={() => { onToggleContext(); }} className={`rounded-lg p-2 transition ${contextOpen ? 'bg-indigo-500/15 text-indigo-300' : 'text-zinc-400 hover:text-white'}`} title="Evidence & plans"><PanelRight size={17} /></button>
      </div>
    </header>
  );
}
