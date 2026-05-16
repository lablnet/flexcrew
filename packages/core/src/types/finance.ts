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
export interface FinanceWorkspace {
  id: string;
  revision: number;
  name: string;
  updatedAt: string;
  source: string;
  data: CashImport;
  budgets: FinanceBudget[];
  scenarios: FinanceScenario[];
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

export type FinanceProposalType = 'add_transaction' | 'update_budget' | 'add_scenario' | 'rename_workspace';

export interface FinanceProposal {
  id: string;
  type: FinanceProposalType;
  description: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  transaction?: {
    date: string;
    description: string;
    category: string;
    type: 'income' | 'expense';
    amount: number;
  };
  budget?: {
    month?: string;
    category: string;
    amount: number;
  };
  scenario?: FinanceScenario;
  workspaceName?: string;
}
