import { useEffect, useMemo, useRef, useState } from 'react';
import { importCashCsv, summarizeCash, type CashImport } from '@flexcrew/core/services/finance/analysis.js';
import type { FinanceImportPreview, FinanceProposal, FinanceWorkspaceInput } from '@flexcrew/core/types/finance.js';
import type { ChatMessage } from '../../../shared/types.js';
import { latestFinanceEvidence, proposalView, type FinancePanelTab } from '../lib/financePresentation.js';
import { FINANCE_SAMPLE } from '../components/finance/sample.js';
import type { useFinanceWorkspace } from './useFinanceWorkspace.js';

const WIDE_LAYOUT = '(min-width: 1280px)';

type WorkspaceStore = Pick<ReturnType<typeof useFinanceWorkspace>, 'workspace' | 'dirty' | 'busy' | 'setError' | 'importData'>;

/**
 * Finance page UI state: the evidence panel (tab, month, open/closed, following the agent's
 * tool evidence) and the import flow. Keeps FinancePage a pure composition root.
 */
export function useFinancePageState(store: WorkspaceStore, options: { active: boolean; messages: ChatMessage[]; processing: boolean; sideBusy: boolean }) {
  const { workspace, dirty, busy } = store;
  const [preview, setPreview] = useState<FinanceImportPreview | null>(null);
  const [importing, setImporting] = useState(false);
  const [month, setMonth] = useState('');
  const [tab, setTab] = useState<FinancePanelTab>('pulse');
  const [workspaceRailOpen, setWorkspaceRailOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(() => window.matchMedia(WIDE_LAYOUT).matches);
  const [followAgent, setFollowAgent] = useState(true);
  const lastEvidence = useRef('');
  const lastWorkspace = useRef<{ id?: string; source?: string } | null>(null);
  const keepTabOnce = useRef(false);
  const months = useMemo(() => summarizeCash(workspace?.data.records ?? []), [workspace?.data.records]);
  const selectedMonth = month || months.at(-1)?.month || '';
  const locked = busy || importing || options.processing || options.sideBusy;
  const evidence = useMemo(() => latestFinanceEvidence(options.messages, workspace?.id, workspace?.revision), [options.messages, workspace?.id, workspace?.revision]);

  useEffect(() => {
    const media = window.matchMedia(WIDE_LAYOUT);
    const resize = () => { setContextOpen(media.matches); };
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);

  // Opening a different workspace starts on the overview. Two changes keep the user's place:
  // an import (it deliberately opens the Workspace tab) and a first save (same data, new ID).
  useEffect(() => {
    const previous = lastWorkspace.current;
    lastWorkspace.current = { id: workspace?.id, source: workspace?.source };
    if (previous && !previous.id && workspace?.id && previous.source === workspace.source) return;
    setMonth('');
    lastEvidence.current = '';
    if (keepTabOnce.current) keepTabOnce.current = false;
    else setTab('pulse');
  }, [workspace?.id, workspace?.source]);

  useEffect(() => {
    if (!options.active || !followAgent || !evidence || lastEvidence.current === evidence.key) return;
    lastEvidence.current = evidence.key;
    setTab(evidence.tab);
    if (evidence.month) setMonth(evidence.month);
    // Keep the reply visible on smaller screens; the evidence toggle opens a drawer there.
    if (window.matchMedia(WIDE_LAYOUT).matches) setContextOpen(true);
  }, [options.active, followAgent, evidence]);

  const showTab = (next: FinancePanelTab) => { setTab(next); setContextOpen(true); };

  const pickImport = async () => {
    if (locked || dirty || preview) return;
    setImporting(true);
    store.setError('');
    try { setPreview(await window.agentApi.pickFinanceImport()); }
    catch (failure) { store.setError((failure as Error).message); }
    finally { setImporting(false); }
  };

  const finishImport = (data: CashImport, source: string) => {
    keepTabOnce.current = true;
    store.importData(data, source);
    setPreview(null);
    showTab('workspace');
  };

  const exploreSample = () => store.importData(importCashCsv(FINANCE_SAMPLE), 'Sample business · fictional data');

  const newChat = async () => {
    if (locked || dirty) return;
    await window.agentApi.newSession('finance');
  };

  /** After a proposal is applied, show the tab and month where its change is visible. */
  const showProposal = (proposal: FinanceProposal, draft: FinanceWorkspaceInput) => {
    const view = proposalView(proposal, draft);
    if (view.month) setMonth(view.month);
    showTab(view.tab);
  };

  return {
    preview, importing, locked, tab, selectedMonth, evidence, workspaceRailOpen, contextOpen, followAgent,
    setTab, setMonth, showTab, showProposal, pickImport, finishImport, exploreSample, newChat,
    closeImport: () => setPreview(null),
    toggleWorkspaceRail: () => setWorkspaceRailOpen((open) => !open),
    closeWorkspaceRail: () => setWorkspaceRailOpen(false),
    toggleContext: () => setContextOpen((open) => !open),
    closeContext: () => setContextOpen(false),
    toggleFollowAgent: () => setFollowAgent((value) => !value),
  };
}
