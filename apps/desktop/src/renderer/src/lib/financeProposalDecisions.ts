import type { FinanceProposalDecision } from '@flexcrew/core/services/finance/proposals.js';

/**
 * Per-device memory of durable proposal decisions (rejected, or applied and then saved).
 * "Applied to draft" is intentionally not stored here: it lives with the unsaved draft and
 * disappears when the draft is discarded or the window reloads.
 */
const STORAGE_KEY = 'flexcrew_finance_proposals';
/** Oldest decisions are forgotten beyond this, so the stored list cannot grow without bound. */
const MAX_DECISIONS = 500;

/** Decisions made this session. Kept so a failed write to storage never loses earlier decisions. */
const remembered: Record<string, FinanceProposalDecision> = {};

function readStored(): Record<string, FinanceProposalDecision> {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    const decisions: Record<string, FinanceProposalDecision> = {};
    // Earlier builds stored "approved" immediately; that is not a durable decision, so drop it.
    for (const [id, value] of Object.entries(parsed ?? {})) if (value === 'saved' || value === 'rejected') decisions[id] = value;
    return decisions;
  } catch {
    return {};
  }
}

export function loadProposalDecisions(): Record<string, FinanceProposalDecision> {
  return { ...readStored(), ...remembered };
}

export function recordProposalDecisions(ids: Iterable<string>, decision: FinanceProposalDecision): Record<string, FinanceProposalDecision> {
  for (const id of ids) {
    // Re-insert so the newest decision is last when the oldest are pruned.
    delete remembered[id];
    remembered[id] = decision;
  }
  // Session decisions go last (newest), so pruning drops the oldest stored ones first.
  const merged = readStored();
  for (const [id, value] of Object.entries(remembered)) { delete merged[id]; merged[id] = value; }
  const entries = Object.entries(merged).slice(-MAX_DECISIONS);
  const decisions = Object.fromEntries(entries) as Record<string, FinanceProposalDecision>;
  // The in-memory copy obeys the same cap.
  for (const id of Object.keys(remembered)) if (!(id in decisions)) delete remembered[id];
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(decisions)); } catch { /* Storage may be unavailable; decisions stay in memory. */ }
  return decisions;
}
