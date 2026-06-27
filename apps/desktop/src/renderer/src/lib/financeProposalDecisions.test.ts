import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** An in-memory localStorage whose writes can be made to fail. */
function stubStorage() {
  const data = new Map<string, string>();
  const control = { failWrites: false };
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { if (control.failWrites) throw new Error('quota'); data.set(key, value); },
  });
  return control;
}

describe('proposal decisions', () => {
  let control: { failWrites: boolean };
  let decisions: typeof import('./financeProposalDecisions.js');

  beforeEach(async () => {
    vi.resetModules();
    control = stubStorage();
    decisions = await import('./financeProposalDecisions.js');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('remembers saved and rejected decisions', () => {
    decisions.recordProposalDecisions(['a'], 'rejected');
    decisions.recordProposalDecisions(['b', 'c'], 'saved');
    expect(decisions.loadProposalDecisions()).toEqual({ a: 'rejected', b: 'saved', c: 'saved' });
  });

  it('keeps earlier decisions when storage stops accepting writes', () => {
    decisions.recordProposalDecisions(['a'], 'rejected');
    control.failWrites = true;
    decisions.recordProposalDecisions(['b'], 'saved');
    expect(decisions.loadProposalDecisions()).toEqual({ a: 'rejected', b: 'saved' });
  });

  it('forgets the oldest decisions beyond the cap instead of growing forever', () => {
    for (let i = 0; i < 520; i++) decisions.recordProposalDecisions([`p${i}`], 'rejected');
    const kept = Object.keys(decisions.loadProposalDecisions());
    expect(kept).toHaveLength(500);
    expect(kept).toContain('p519');
    expect(kept).not.toContain('p0');
  });
});
