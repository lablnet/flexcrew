import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Database, Download, PanelLeft, PanelRight, Save, Upload, Wallet } from 'lucide-react';
import { importCashCsv, summarizeCash } from '@flexcrew/core/services/finance/analysis.js';
import type { FinanceImportPreview, FinanceProposal } from '@flexcrew/core/types/finance.js';
import { useFinanceWorkspace } from '../hooks/useFinanceWorkspace.js';
import { FinanceImportMapper } from '../components/finance/FinanceImportMapper.js';
import { AskFinance, type AskFinanceProps } from '../components/finance/AskFinance.js';
import { FinanceWorkspaceRail } from '../components/finance/FinanceWorkspaceRail.js';
import { FinanceContextPanel } from '../components/finance/FinanceContextPanel.js';
import { FINANCE_SAMPLE } from '../components/finance/sample.js';
import { downloadCsv } from '../lib/download.js';
import { financeButton } from '../components/finance/styles.js';
import { latestFinanceEvidence, type FinancePanelTab } from '../lib/financePresentation.js';

interface FinancePageProps extends Omit<AskFinanceProps, 'workspaceId' | 'workspaceName' | 'revision' | 'dirty'> {
  active: boolean;
}

/** Finance is a conversation workspace; charts and editable plans are supporting evidence. */
export function FinancePage(props: FinancePageProps) {
  const store = useFinanceWorkspace(props.active, props.sessionName);
  const { workspace, dirty, busy } = store;
  const [preview, setPreview] = useState<FinanceImportPreview | null>(null);
  const [importing, setImporting] = useState(false);
  const [month, setMonth] = useState('');
  const [tab, setTab] = useState<FinancePanelTab>('pulse');
  const [workspaceRailOpen, setWorkspaceRailOpen] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(() => window.matchMedia('(min-width: 1280px)').matches);
  const [followAgent, setFollowAgent] = useState(true);
  const lastEvidence = useRef('');
  const dialog = useRef<HTMLDivElement>(null);
  const importButton = useRef<HTMLButtonElement>(null);
  const workspaceMenuRef = useRef<HTMLDivElement>(null);
  const months = useMemo(() => summarizeCash(workspace?.data.records ?? []), [workspace?.data]);
  const selectedMonth = month || months.at(-1)?.month || '';
  const locked = busy || importing || props.processing;
  const evidence = useMemo(() => latestFinanceEvidence(props.messages, workspace?.id, workspace?.revision), [props.messages, workspace?.id, workspace?.revision]);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1280px)');
    const resize = () => { setContextOpen(media.matches); };
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);

  useEffect(() => {
    if (!workspaceMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(event.target as Node)) {
        setWorkspaceMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setWorkspaceMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [workspaceMenuOpen]);

  useEffect(() => {
    setMonth('');
    setTab('pulse');
    lastEvidence.current = '';
  }, [workspace?.id, workspace?.source]);

  useEffect(() => {
    if (!props.active || !followAgent || !evidence || lastEvidence.current === evidence.key) return;
    lastEvidence.current = evidence.key;
    setTab(evidence.tab);
    if (evidence.month) setMonth(evidence.month);
    // Keep the reply visible on smaller screens; the evidence toggle opens a drawer there.
    if (window.matchMedia('(min-width: 1280px)').matches) setContextOpen(true);
  }, [props.active, followAgent, evidence]);

  useEffect(() => {
    if (!preview) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>('button,select')?.focus();
    return () => previousFocus?.isConnected ? previousFocus.focus() : importButton.current?.focus();
  }, [preview]);

  const pickImport = async () => {
    if (locked || dirty || preview) return;
    setImporting(true);
    store.setError('');
    try { setPreview(await window.agentApi.pickFinanceImport()); }
    catch (failure) { store.setError((failure as Error).message); }
    finally { setImporting(false); }
  };

  const newChat = async () => {
    if (locked || dirty) return;
    await window.agentApi.newSession('finance');
  };

  const handleApplyProposal = (proposal: FinanceProposal) => {
    if (!workspace) return;
    if (proposal.type === 'add_transaction' && proposal.transaction) {
      const maxRow = workspace.data.records.reduce((max, r) => Math.max(max, r.sourceRow), 1);
      const newRecord = {
        sourceRow: maxRow + 1,
        date: proposal.transaction.date,
        description: proposal.transaction.description,
        category: proposal.transaction.category,
        type: proposal.transaction.type,
        amount: proposal.transaction.amount,
      };
      store.update({
        data: {
          ...workspace.data,
          records: [...workspace.data.records, newRecord],
        },
      });
      setTab('records');
      setContextOpen(true);
    } else if (proposal.type === 'update_budget' && proposal.budget) {
      const existing = workspace.budgets.filter((b) => b.category !== proposal.budget!.category);
      store.update({
        budgets: [...existing, { category: proposal.budget.category, amount: proposal.budget.amount, month: proposal.budget.month || selectedMonth }],
      });
      setTab('budgets');
      setContextOpen(true);
    } else if (proposal.type === 'add_scenario' && proposal.scenario) {
      store.update({
        scenarios: [...workspace.scenarios, proposal.scenario],
      });
      setTab('scenarios');
      setContextOpen(true);
    } else if (proposal.type === 'rename_workspace' && proposal.workspaceName) {
      store.update({
        name: proposal.workspaceName,
      });
      setTab('workspace');
      setContextOpen(true);
    }
  };

  return (
    <main aria-label="Finance workspace" className="flex h-full min-h-0 min-w-0 flex-col text-zinc-100 relative overflow-hidden">
      <header className="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3 bg-surface-sidebar">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            aria-label="Toggle Finance workspaces rail"
            title={workspaceRailOpen ? 'Hide workspaces rail' : 'Show workspaces rail'}
            aria-expanded={workspaceRailOpen}
            onClick={() => {
              setWorkspaceRailOpen(!workspaceRailOpen);
              setWorkspaceMenuOpen(false);
            }}
            className={`rounded-lg p-1.5 transition ${workspaceRailOpen ? 'bg-indigo-500/15 text-indigo-300' : 'text-zinc-400 hover:text-white'}`}
          >
            <PanelLeft size={17} />
          </button>
          <div className="flex items-center gap-2">
            <Wallet size={19} className="text-indigo-400 shrink-0" />
            <h1 className="m-0 text-sm font-semibold">Finance</h1>
            <span className="rounded-full bg-indigo-500/10 px-2 py-0.5 text-[10px] text-indigo-300">Preview</span>
          </div>

          <span className="text-zinc-700 select-none hidden sm:inline">/</span>

          {/* Compact workspace switcher popover */}
          <div className="relative" ref={workspaceMenuRef}>
            <button
              type="button"
              aria-label="Select finance workspace"
              aria-expanded={workspaceMenuOpen}
              aria-haspopup="true"
              onClick={() => setWorkspaceMenuOpen(!workspaceMenuOpen)}
              className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-xs text-zinc-200 transition hover:bg-white/[0.06] hover:border-white/20 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
            >
              <Database size={13} className="text-indigo-400 shrink-0" />
              <span className="max-w-[150px] truncate font-medium">
                {workspace?.name || 'No workspace selected'}
              </span>
              {dirty && <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" title="Unsaved changes" />}
              <ChevronDown size={13} className={`text-zinc-400 transition-transform ${workspaceMenuOpen ? 'rotate-180' : ''}`} />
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
                    disabled={locked || dirty || !!preview}
                    onClick={() => {
                      setWorkspaceMenuOpen(false);
                      void pickImport();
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
                        setTab('workspace');
                        setContextOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04] transition"
                    >
                      <Database size={13} />
                      <span>View workspace details</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {workspace && <button type="button" className={`${financeButton} ${dirty ? 'border-indigo-500/30 text-indigo-200 bg-indigo-500/10' : ''}`} disabled={locked || !dirty || !workspace.name.trim()} onClick={() => void store.save()}><Save size={14} />Save workspace</button>}
          <button type="button" ref={importButton} className={financeButton} disabled={locked || dirty || !!preview} onClick={() => void pickImport()}><Upload size={14} />{importing ? 'Reading file…' : 'Import CSV / XLSX'}</button>
          <button type="button" aria-label="Toggle Finance evidence" aria-expanded={contextOpen} onClick={() => { setContextOpen(!contextOpen); }} className={`rounded-lg p-2 transition ${contextOpen ? 'bg-indigo-500/15 text-indigo-300' : 'text-zinc-400 hover:text-white'}`} title="Evidence & plans"><PanelRight size={17} /></button>
        </div>
      </header>

      {(store.error || dirty || busy) && <div role={store.error ? 'alert' : 'status'} className={`shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2 text-xs ${store.error ? 'text-amber-300 bg-amber-400/5' : 'text-zinc-400 bg-white/[0.02]'}`}>
        <span>{store.error || (busy ? 'Loading workspace…' : 'Unsaved changes. Save or discard this draft before switching workspaces, importing, or asking the agent.')}</span>
        {dirty && <button type="button" disabled={locked} onClick={() => void store.discard()} className="text-indigo-300 hover:text-indigo-200 disabled:opacity-50">Discard draft</button>}
      </div>}
      {!dirty && !busy && workspace && <span role="status" className="sr-only">Saved revision {workspace.revision}. Imports, budgets, and scenarios are retained after restarting.</span>}

      <div className="relative flex flex-1 min-h-0 min-w-0">
        {workspaceRailOpen && (
          <FinanceWorkspaceRail
            catalog={store.catalog}
            workspace={workspace}
            dirty={dirty}
            disabled={locked || !!preview}
            onSelect={(id) => {
              void store.select(id);
            }}
            onImport={() => void pickImport()}
            onClose={() => setWorkspaceRailOpen(false)}
            className="flex w-56 shrink-0 flex-col border-r border-white/[0.06] bg-surface-sidebar"
          />
        )}
        <AskFinance
          key={props.sessionName}
          {...props}
          workspaceId={workspace?.id}
          workspaceName={workspace?.name}
          revision={workspace?.revision}
          currency={workspace?.data.currency ?? 'USD'}
          dirty={dirty || !!preview}
          busy={busy || importing}
          messages={props.agentReady ? props.messages : []}
          streamText={props.agentReady ? props.streamText : ''}
          onApplyProposal={handleApplyProposal}
          onExploreSample={() => store.importData(importCashCsv(FINANCE_SAMPLE), 'Sample business · fictional data')}
          onImport={() => void pickImport()}
          onNewChat={newChat}
          onShowEvidence={() => { setTab('workspace'); setContextOpen(true); }}
        />
        <FinanceContextPanel key={workspace?.id ?? workspace?.source ?? 'empty'} workspace={workspace} tab={tab} month={selectedMonth} disabled={locked} dirty={dirty} followAgent={followAgent} sourceRows={evidence?.sourceRows ?? []} onTab={setTab} onMonth={setMonth} onFollowAgent={() => setFollowAgent(!followAgent)} onUpdate={store.update} onClose={() => setContextOpen(false)} onDiscard={() => void store.discard()} className={`${contextOpen ? 'flex' : 'hidden'} absolute inset-y-0 right-0 z-30 w-[min(100%,420px)] shrink-0 flex-col border-l border-white/[0.06] bg-surface-sidebar shadow-2xl xl:static xl:z-auto xl:w-[420px] xl:shadow-none`} />
      </div>

      {preview && <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-4" onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); setPreview(null); }
        if (event.key === 'Tab') {
          const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),select,input:not(:disabled),[tabindex="0"]') ?? []);
          const first = controls[0], last = controls.at(-1);
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }
      }}>
        <div ref={dialog} role="dialog" aria-modal="true" aria-label="Import Finance data" className="max-h-[90%] w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/10 bg-surface-panel shadow-2xl">
          <FinanceImportMapper preview={preview} onCancel={() => setPreview(null)} onImport={(data, source) => { store.importData(data, source); setPreview(null); setTab('workspace'); setContextOpen(true); }} />
          <div className="px-5 pb-5"><button type="button" className="flex items-center gap-2 text-xs text-zinc-400 hover:text-indigo-300" onClick={() => downloadCsv('finance-template.csv', FINANCE_SAMPLE.split('\n')[0] + '\n')}><Download size={13} />Download a CSV template</button></div>
        </div>
      </div>}
    </main>
  );
}
