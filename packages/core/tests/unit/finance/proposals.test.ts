import { describe, expect, it } from 'vitest';
import { parseFinanceProposalOutput, resolveProposalStatus, type FinanceProposalContext } from '../../../src/services/finance/proposals.js';
import { financeMonthlySummaryCsv } from '../../../src/services/finance/exports.js';
import type { FinanceProposal } from '../../../src/types/finance.js';

const proposal = (fields: Partial<FinanceProposal> = {}): FinanceProposal => ({
  id: 'prop_1', type: 'rename_workspace', description: 'Rename', status: 'pending', createdAt: '2026-11-18T00:00:00Z',
  workspaceId: 'ws-a', revision: 3, workspaceName: 'Acme', ...fields,
});
const context = (fields: Partial<FinanceProposalContext> = {}): FinanceProposalContext => ({
  workspaceId: 'ws-a', revision: 3, appliedIds: new Set(), decisions: {}, ...fields,
});

describe('parseFinanceProposalOutput', () => {
  it('reads proposals from finance_propose_edit results only', () => {
    const output = JSON.stringify({ status: 'pending_approval', requiresApproval: true, proposal: proposal() });
    expect(parseFinanceProposalOutput(output)?.id).toBe('prop_1');
    expect(parseFinanceProposalOutput('{"operation":"summary"}')).toBeNull();
    expect(parseFinanceProposalOutput('requiresApproval but not json')).toBeNull();
    expect(parseFinanceProposalOutput(JSON.stringify({ requiresApproval: true, proposal: { description: 'no id' } }))).toBeNull();
    expect(parseFinanceProposalOutput('')).toBeNull();
  });
});

describe('resolveProposalStatus', () => {
  it('is pending only for the workspace revision it was made against', () => {
    expect(resolveProposalStatus(proposal(), context())).toBe('pending');
    expect(resolveProposalStatus(proposal(), context({ revision: 4 }))).toBe('stale');
    expect(resolveProposalStatus(proposal(), context({ workspaceId: 'ws-b' }))).toBe('stale');
    expect(resolveProposalStatus(proposal(), context({ workspaceId: undefined, revision: undefined }))).toBe('stale');
  });

  it('shows "applied" only while the approval lives in the current draft (regression: stuck after discard)', () => {
    const applied = context({ appliedIds: new Set(['prop_1']) });
    expect(resolveProposalStatus(proposal(), applied)).toBe('applied');
    // Discarding the draft clears the applied set, so the card becomes approvable again.
    expect(resolveProposalStatus(proposal(), context())).toBe('pending');
  });

  it('keeps durable decisions, ignoring legacy stored "approved" flags', () => {
    expect(resolveProposalStatus(proposal(), context({ decisions: { prop_1: 'rejected' } }))).toBe('rejected');
    expect(resolveProposalStatus(proposal(), context({ revision: 4, decisions: { prop_1: 'saved' } }))).toBe('saved');
    expect(resolveProposalStatus(proposal(), context({ decisions: { prop_1: 'approved' } }))).toBe('pending');
  });
});

describe('financeMonthlySummaryCsv', () => {
  it('exports monthly totals in decimal units', () => {
    const csv = financeMonthlySummaryCsv([
      { sourceRow: 2, date: '2026-01-10', description: 'Client', category: 'Sales', type: 'income', amount: 100000 },
      { sourceRow: 3, date: '2026-01-20', description: 'Hosting', category: 'Software', type: 'expense', amount: 5050 },
    ], 'USD');
    expect(csv.split(/\r?\n/).slice(0, 2)).toEqual(['month,income,expenses,net,currency', '2026-01,1000.00,50.50,949.50,USD']);
  });
});

describe('proposal hardening', () => {
  it('rejects look-alike tool output', () => {
    const wrap = (value: Record<string, unknown>) => JSON.stringify({ requiresApproval: true, proposal: proposal(), ...value });
    expect(parseFinanceProposalOutput(wrap({ requiresApproval: 'yes' }))).toBeNull();
    expect(parseFinanceProposalOutput(wrap({ proposal: { ...proposal(), type: 'wire_money' } }))).toBeNull();
    expect(parseFinanceProposalOutput(wrap({ proposal: { ...proposal(), description: 5 } }))).toBeNull();
  });

  it('a stale proposal is never shown as applied, but durable decisions still win', () => {
    const stale = proposal({ revision: 2 });
    expect(resolveProposalStatus(stale, context({ appliedIds: new Set(['prop_1']) }))).toBe('stale');
    expect(resolveProposalStatus(stale, context({ decisions: { prop_1: 'saved' } }))).toBe('saved');
  });
});
