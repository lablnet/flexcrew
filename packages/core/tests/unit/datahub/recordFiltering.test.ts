import { describe, expect, it } from 'vitest';
import {
  filterRecords,
  sortRecords,
  filterAndSortRecords,
  parseFilterExpression,
} from '../../../src/services/datahub/recordFiltering.js';

describe('DataHub Record Filtering and Sorting', () => {
  const sampleRows = [
    { id: '1', title: 'MacBook Pro', price: '$ 1,999.00', category: 'Laptops', stock: 15, active: true },
    { id: '2', title: 'Dell XPS 13', price: '$ 1,299.00', category: 'Laptops', stock: 4, active: true },
    { id: '3', title: 'iPad Air', price: '$ 599.00', category: 'Tablets', stock: 0, active: false },
    { id: '4', title: 'Magic Mouse', price: '$ 79.00', category: 'Accessories', stock: 45, active: true },
    { id: '5', title: 'USB-C Cable', price: '$ 19.99', category: 'Accessories', stock: 100, active: true },
  ];

  describe('parseFilterExpression', () => {
    it('detects comparison operators', () => {
      expect(parseFilterExpression('> 100')).toEqual({ operator: '>', operand: '100' });
      expect(parseFilterExpression('<= 50.5')).toEqual({ operator: '<=', operand: '50.5' });
      expect(parseFilterExpression('= Laptops')).toEqual({ operator: '=', operand: 'Laptops' });
      expect(parseFilterExpression('!= Inactive')).toEqual({ operator: '!=', operand: 'Inactive' });
      expect(parseFilterExpression('Apple')).toEqual({ operator: 'contains', operand: 'Apple' });
    });
  });

  describe('filterRecords', () => {
    it('searches across all columns by substring', () => {
      const results = filterRecords(sampleRows, { query: 'laptops' });
      expect(results).toHaveLength(2); // MacBook Pro, Dell XPS 13
      expect(results.map((r) => r.title)).toEqual(['MacBook Pro', 'Dell XPS 13']);
    });

    it('filters specific column by substring', () => {
      const results = filterRecords(sampleRows, { column: 'category', query: 'accessories' });
      expect(results).toHaveLength(2);
      expect(results.map((r) => r.title)).toEqual(['Magic Mouse', 'USB-C Cable']);
    });

    it('filters numeric column with > operator', () => {
      const results = filterRecords(sampleRows, { column: 'price', query: '> 1000' });
      expect(results).toHaveLength(2);
      expect(results.map((r) => r.title)).toEqual(['MacBook Pro', 'Dell XPS 13']);
    });

    it('filters numeric column with <= operator', () => {
      const results = filterRecords(sampleRows, { column: 'price', query: '<= 100' });
      expect(results).toHaveLength(2);
      expect(results.map((r) => r.title)).toEqual(['Magic Mouse', 'USB-C Cable']);
    });

    it('filters by exact equality with = operator', () => {
      const results = filterRecords(sampleRows, { column: 'category', query: '= tablets' });
      expect(results).toHaveLength(1);
      expect(results[0].title).toBe('iPad Air');
    });

    it('filters by inequality with != operator', () => {
      const results = filterRecords(sampleRows, { column: 'category', query: '!= laptops' });
      expect(results).toHaveLength(3);
      expect(results.map((r) => r.title)).toEqual(['iPad Air', 'Magic Mouse', 'USB-C Cable']);
    });

    it('returns all records when query is empty', () => {
      expect(filterRecords(sampleRows, { query: '   ' })).toHaveLength(5);
    });
  });

  describe('sortRecords', () => {
    it('sorts numeric values in ascending order', () => {
      const sorted = sortRecords(sampleRows, { column: 'price', direction: 'asc' });
      expect(sorted.map((r) => r.title)).toEqual([
        'USB-C Cable',   // 19.99
        'Magic Mouse',   // 79.00
        'iPad Air',      // 599.00
        'Dell XPS 13',   // 1299.00
        'MacBook Pro',   // 1999.00
      ]);
    });

    it('sorts numeric values in descending order', () => {
      const sorted = sortRecords(sampleRows, { column: 'price', direction: 'desc' });
      expect(sorted.map((r) => r.title)).toEqual([
        'MacBook Pro',
        'Dell XPS 13',
        'iPad Air',
        'Magic Mouse',
        'USB-C Cable',
      ]);
    });

    it('sorts string values alphabetically', () => {
      const sorted = sortRecords(sampleRows, { column: 'title', direction: 'asc' });
      expect(sorted.map((r) => r.title)).toEqual([
        'Dell XPS 13',
        'iPad Air',
        'MacBook Pro',
        'Magic Mouse',
        'USB-C Cable',
      ]);
    });

    it('handles missing and null values gracefully at the end', () => {
      const rowsWithNulls = [
        { id: '1', score: 50 },
        { id: '2', score: null },
        { id: '3', score: 10 },
        { id: '4' },
      ];
      const sorted = sortRecords(rowsWithNulls, { column: 'score', direction: 'asc' });
      expect(sorted.map((r) => r.id)).toEqual(['3', '1', '2', '4']);
    });
  });

  describe('filterAndSortRecords', () => {
    it('combines filtering and sorting in one pass', () => {
      const results = filterAndSortRecords(
        sampleRows,
        { column: 'category', query: 'accessories' },
        { column: 'price', direction: 'desc' }
      );
      expect(results.map((r) => r.title)).toEqual(['Magic Mouse', 'USB-C Cable']);
    });
  });
});
