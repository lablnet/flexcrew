import type { CashImport } from '../services/finance/analysis.js';

export interface FinanceBudget { month: string; category: string; amount: number }
export interface FinanceScenario {
  id: string;
  name: string;
  startingCash: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  additionalMonthlyCost: number;
  incomeChangePercent: number;
  oneTimeCost: number;
}
/**
 * An investment position the user holds, valued with live market prices.
 * One holding per symbol: buying more updates its quantity and cost basis.
 */
export interface FinanceHoldingInput {
  /** Normalized ticker symbol, for example "AAPL" or "BRK.B". */
  symbol: string;
  /** Optional label shown next to the symbol. */
  name: string;
  /** Number of units as an exact decimal string with up to 8 decimals ("10", "0.5"). */
  quantity: string;
  /** Currency the symbol trades in; prices are in this currency. */
  currency: string;
  /** Total amount paid, in minor units of `currency`. Absent when unknown, so no gain or loss is shown. */
  costBasis?: number;
  /** Optional date the position was opened (YYYY-MM-DD). */
  acquiredOn?: string;
}
export interface FinanceHolding extends FinanceHoldingInput {
  /** Stable UUID so corrections and proposals target the same position. */
  id: string;
}

export interface FinanceWorkspace {
  id: string;
  revision: number;
  name: string;
  updatedAt: string;
  source: string;
  data: CashImport;
  budgets: FinanceBudget[];
  scenarios: FinanceScenario[];
  /** Investment holdings. Absent on workspaces saved before holdings existed. */
  holdings?: FinanceHolding[];
}
export type FinanceWorkspaceSummary = Pick<FinanceWorkspace, 'id' | 'name' | 'revision' | 'updatedAt'> & { currency: string; recordCount: number };
export type FinanceWorkspaceInput = Omit<FinanceWorkspace, 'id' | 'revision' | 'updatedAt'> & { id?: string; revision?: number };

/** Column indexes are scoped to the selected sheet; -1 means use the supplied default. */
export interface FinanceMapping {
  date: number;
  description: number;
  category: number;
  amount: number;
  type: number;
  currency: number;
  defaultCurrency: string;
  direction: 'signed' | 'type';
  dateFormat: 'iso' | 'day-first' | 'month-first';
}
export interface FinanceImportTable { sheet: string; headers: string[]; rows: string[][] }
export interface FinanceImportPreview { source: string; tables: FinanceImportTable[] }

export type FinanceProposalType =
  | 'add_transaction'
  | 'update_transaction'
  | 'delete_transaction'
  | 'update_budget'
  | 'add_scenario'
  | 'rename_workspace'
  | 'add_holding'
  | 'update_holding'
  | 'remove_holding';

/** A transaction without its row identity; amounts are positive integer minor units. */
export interface FinanceTransactionInput {
  date: string;
  description: string;
  category: string;
  type: 'income' | 'expense';
  amount: number;
}

export interface FinanceProposal {
  id: string;
  type: FinanceProposalType;
  description: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  /** Saved workspace and revision the proposal was made against; approval is refused elsewhere. */
  workspaceId?: string;
  revision?: number;
  /** Target row for update_transaction / delete_transaction. */
  sourceRow?: number;
  /** Row as it was in the analysed revision; approval is refused if the row has changed since. */
  previous?: FinanceTransactionInput;
  transaction?: FinanceTransactionInput;
  budget?: {
    month?: string;
    category: string;
    amount: number;
  };
  scenario?: FinanceScenario;
  workspaceName?: string;
  /** Target holding for update_holding / remove_holding. */
  holdingId?: string;
  /** Holding as it was in the analysed revision; approval is refused if it has changed since. */
  previousHolding?: FinanceHoldingInput;
  /** New or corrected holding for add_holding / update_holding. */
  holding?: FinanceHoldingInput;
}
