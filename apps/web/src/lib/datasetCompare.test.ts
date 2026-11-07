import { describe, expect, it } from 'vitest';
import { compareDatasets, sharedColumns } from './datasetCompare.js';

const t = (rows: Array<Record<string, string>>, columns = ['id', 'price']) => ({ columns, rows });

describe('compareDatasets', () => {
  it('finds added, removed, changed and unchanged rows', () => {
    const diff = compareDatasets(
      t([{ id: '1', price: '10' }, { id: '2', price: '20' }, { id: '3', price: '30' }]),
      t([{ id: '2', price: '25' }, { id: '3', price: '30' }, { id: '4', price: '40' }]),
      'id',
    );
    expect(diff.added.map((r) => r.id)).toEqual(['4']);
    expect(diff.removed.map((r) => r.id)).toEqual(['1']);
    expect(diff.changed).toEqual([{ key: '2', fields: [{ column: 'price', before: '20', after: '25' }] }]);
    expect(diff.unchanged).toBe(1);
  });
  it('skips rows with an empty or repeated key', () => {
    const diff = compareDatasets(t([{ id: '', price: '1' }, { id: '1', price: '1' }, { id: '1', price: '2' }]), t([{ id: '1', price: '1' }]), 'id');
    expect(diff.skipped).toBe(2);
    expect(diff.unchanged).toBe(1);
  });
  it('compares only columns both tables have', () => {
    const diff = compareDatasets(t([{ id: '1', price: '1', old: 'a' }], ['id', 'price', 'old']), t([{ id: '1', price: '1', fresh: 'b' }], ['id', 'price', 'fresh']), 'id');
    expect(diff.changed).toEqual([]);
    expect(sharedColumns(['id', 'old'], ['id', 'fresh'])).toEqual(['id']);
  });
});
