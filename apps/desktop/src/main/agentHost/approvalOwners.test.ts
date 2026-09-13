import { describe, expect, it } from 'vitest';
import { approvalOwner, waitingApprovals, type ApprovalHostLike } from './approvalOwners.js';

const host = (name: string, approvals: string[] = []): ApprovalHostLike => ({
  sessionName: () => name,
  turns: { pendingInteractions: () => [...approvals.map(id => ({ kind: 'approval', id, type: 'shell', details: `d-${id}` })), { kind: 'question', id: `q-${name}` }] },
});
const hosts = (() => {
  const active = host('open', ['a1']);
  const parked = host('background', ['b1']);
  const beside = host('beside', ['s1']);
  return { active, parked, beside, source: { active, parked: () => [parked], secondary: () => [beside] } };
})();

describe('approval owners', () => {
  it('lists every chat\'s approvals in the order open, background, beside, without questions', () => {
    expect(waitingApprovals(hosts.source).map(item => [item.sessionName, item.id])).toEqual([['open', 'a1'], ['background', 'b1'], ['beside', 's1']]);
  });
  it('finds the host that owns an approval, wherever it is, and falls back to the open chat', () => {
    expect(approvalOwner(hosts.source, 'b1')).toBe(hosts.parked);
    expect(approvalOwner(hosts.source, 's1')).toBe(hosts.beside);
    expect(approvalOwner(hosts.source, 'a1')).toBe(hosts.active);
    expect(approvalOwner(hosts.source, 'unknown')).toBe(hosts.active);
  });
});
