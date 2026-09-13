import { describe, expect, it } from 'vitest';
import { buildContextBreakdown } from '@flexcrew/core/context/breakdown.js';
import { contextCardRows, contextCardSummary } from './contextCard.js';

describe('context usage card', () => {
  const breakdown = buildContextBreakdown([
    { id: 'system', tokens: 2000 }, { id: 'tools', tokens: 6000 }, { id: 'skills', tokens: 5 }, { id: 'messages', tokens: 12000 },
  ], 100_000);

  it('lists every category with tokens, share and a themed bar', () => {
    const rows = contextCardRows(breakdown);
    expect(rows.map(r => r.label)).toEqual(['System prompt', 'Tools', 'Skills', 'Attached files', 'Messages']);
    expect(rows[1]).toMatchObject({ tokens: '6,000', percent: '6.0%', width: 6 });
    expect(rows[2]!.percent).toBe('<0.1%');
    expect(rows[3]).toMatchObject({ tokens: '0', percent: '0.0%' });
    expect(rows.every(r => r.barClass.startsWith('bg-'))).toBe(true);
  });

  it('summarises usage and warns near the limit', () => {
    expect(contextCardSummary(breakdown)).toEqual({ headline: '20,005 of 100,000 tokens used (20.0%)', free: '79,995 free', tone: 'ok' });
    expect(contextCardSummary(buildContextBreakdown([{ id: 'messages', tokens: 90 }], 100)).tone).toBe('warn');
    expect(contextCardSummary(buildContextBreakdown([{ id: 'messages', tokens: 99 }], 100)).tone).toBe('full');
  });
});
