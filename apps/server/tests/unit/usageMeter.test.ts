import { describe, expect, it } from 'vitest';
import { UsageMeter } from '../../src/apps/runs/service/usageMeter.js';

const dbWith = (input: number, output: number) => ({ query: async () => [{ input_tokens: String(input), output_tokens: String(output) }] }) as never;

describe('UsageMeter', () => {
  it('has no limit when set to 0', async () => {
    await expect(new UsageMeter(dbWith(10_000_000, 0), 0).assertWithinLimit('u')).resolves.toBeUndefined();
  });
  it('allows a user below the limit', async () => {
    await expect(new UsageMeter(dbWith(400, 99), 500).assertWithinLimit('u')).resolves.toBeUndefined();
  });
  it('refuses at the limit with a 429', async () => {
    await expect(new UsageMeter(dbWith(400, 100), 500).assertWithinLimit('u')).rejects.toMatchObject({ statusCode: 429, code: 'usage_limit' });
  });
  it('skips the write when nothing was used', async () => {
    const db = { query: () => { throw new Error('should not write'); } } as never;
    await new UsageMeter(db, 0).record('u', { input: 0, output: 0 });
  });
});
