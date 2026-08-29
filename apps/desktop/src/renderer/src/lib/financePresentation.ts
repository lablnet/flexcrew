import type { ChatMessage } from '../../../shared/types.js';
import type { FinanceProposal, FinanceScenario, FinanceWorkspaceInput } from '@flexcrew/core/types/finance.js';
import { evaluateScenario } from '@flexcrew/core/services/finance/planning.js';
import { formatCashAmount, type CashRecord } from '@flexcrew/core/services/finance/analysis.js';

export type FinancePanelTab = 'pulse' | 'budgets' | 'scenarios' | 'records' | 'portfolio' | 'workspace';

const operationTabs: Record<string, FinancePanelTab> = {
  summary: 'pulse', transactions: 'records', budgets: 'budgets',
  scenarios: 'scenarios', scenario: 'scenarios',
  // finance_analyze holdings and finance_market portfolio both describe the Portfolio tab.
  holdings: 'portfolio', portfolio: 'portfolio',
};

/** Follow only structured tool evidence for the selected saved revision, never assistant prose. */
export function latestFinanceEvidence(messages: ChatMessage[], workspaceId?: string, revision?: number) {
  if (!workspaceId || !revision) return null;
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    if (message.role !== 'tool') continue;
    try {
      const evidence = JSON.parse(message.content);
      if (evidence.workspace?.id !== workspaceId || evidence.workspace?.revision !== revision) continue;
      const tab = operationTabs[evidence.operation];
      if (!tab) continue;
      const month = evidence.result?.month ?? evidence.result?.comparedMonth;
      const records = Array.isArray(evidence.result?.records) ? evidence.result.records : [];
      return {
        key: message.content,
        tab,
        month: typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : null,
        sourceRows: records.map((record: { sourceRow?: unknown }) => record.sourceRow).filter((row: unknown): row is number => Number.isSafeInteger(row) && Number(row) >= 2),
      };
    } catch { /* Non-Finance tool output is ordinary chat content. */ }
  }
  return null;
}

/** Keep host-supplied turn metadata in history while showing the user's question naturally. */
export function financeConversationMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((message) => {
    if (message.role !== 'user') return message;
    const content = message.content.replace(/^\[Finance workspace [^\n]*; ID [^\n]*; revision \d+\]\n/, '');
    return content === message.content ? message : { ...message, content };
  });
}

const proposalTabs: Record<FinanceProposal['type'], FinancePanelTab> = {
  add_transaction: 'records', update_transaction: 'records', delete_transaction: 'records',
  update_budget: 'budgets', add_scenario: 'scenarios', rename_workspace: 'workspace',
  add_holding: 'portfolio', update_holding: 'portfolio', remove_holding: 'portfolio',
};

/**
 * Where to show an applied proposal: its evidence tab, plus its month when that month still
 * has transactions in the updated draft (a deletion can empty a month).
 */
export function proposalView(proposal: FinanceProposal, draft: FinanceWorkspaceInput): { tab: FinancePanelTab; month: string | null } {
  const month = proposal.transaction?.date.slice(0, 7) ?? proposal.previous?.date.slice(0, 7) ?? proposal.budget?.month ?? null;
  const hasData = !!month && draft.data.records.some((record) => record.date.startsWith(month));
  return { tab: proposalTabs[proposal.type], month: hasData || proposal.type === 'update_budget' ? month : null };
}

/** Runway text for a scenario card; invalid assumptions show their validation message instead. */
export function scenarioRunwayLabel(scenario: FinanceScenario): string {
  try {
    const result = evaluateScenario(scenario);
    return result.runwayMonths === null ? 'No depletion at this rate' : `${result.runwayMonths.toFixed(1)} months`;
  } catch (error) {
    return (error as Error).message;
  }
}

/** "100.00 EUR at 1.10 (2026-01-02)" for a transaction converted on import; empty otherwise. */
export function originalAmountText(record: Pick<CashRecord, 'original'>): string {
  const original = record.original;
  return original ? `${formatCashAmount(original.amount)} ${original.currency} at ${original.rate} (${original.rateDate})` : '';
}
