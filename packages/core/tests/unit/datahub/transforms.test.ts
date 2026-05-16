import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  parseNumber,
  stripWhitespace,
  toLowerCase,
  toUpperCase,
  regexExtract,
  textReplace,
  defaultValue,
  applyFieldTransform,
  transformFieldValue,
  transformRow,
  applyFieldTransforms,
} from '../../../src/services/datahub/transforms/transforms.js';
import {
  getTransformSettings,
  saveTransformSettings,
} from '../../../src/services/datahub/transforms/settings.js';
import { DatasetStore } from '../../../src/services/datahub/datasetStore.js';
import { templateRevision } from '../../../src/services/datahub/templateHistory.js';
import type { ExtractionTemplate } from '../../../src/types/datahub.js';

describe('DataHub Field Transformers', () => {
  describe('parseNumber', () => {
    it('parses formatted US currency and units', () => {
      expect(parseNumber('$ 1,299.00 / mo')).toBe(1299);
      expect(parseNumber('$1,250.00')).toBe(1250);
      expect(parseNumber('$12.99')).toBe(12.99);
      expect(parseNumber('45 miles')).toBe(45);
      expect(parseNumber('10,000 items')).toBe(10000);
    });

    it('parses European comma decimal separators', () => {
      expect(parseNumber('€ 1.250,50', ',')).toBe(1250.5);
      expect(parseNumber('14,95 EUR', ',')).toBe(14.95);
    });

    it('parses negative amounts and accounting parentheses', () => {
      expect(parseNumber('-$25.50')).toBe(-25.5);
      expect(parseNumber('(1,250.00)')).toBe(-1250);
      expect(parseNumber('- 500')).toBe(-500);
    });

    it('handles non-numeric or empty input gracefully', () => {
      expect(parseNumber('Free')).toBeNull();
      expect(parseNumber('')).toBeNull();
      expect(parseNumber(null)).toBeNull();
      expect(parseNumber(undefined)).toBeNull();
      expect(parseNumber(1234)).toBe(1234);
    });
  });

  describe('stripWhitespace', () => {
    it('trims and collapses internal whitespaces', () => {
      expect(stripWhitespace('   hello   world   ')).toBe('hello world');
      expect(stripWhitespace("line 1 \n\t  line 2 \r\n line 3")).toBe('line 1 line 2 line 3');
      expect(stripWhitespace('')).toBe('');
      expect(stripWhitespace(null)).toBe('');
    });
  });

  describe('toLowerCase & toUpperCase', () => {
    it('normalizes casing', () => {
      expect(toLowerCase('APPLE MacBook Pro')).toBe('apple macbook pro');
      expect(toUpperCase('sku-123')).toBe('SKU-123');
    });
  });

  describe('regexExtract', () => {
    it('extracts pattern matches and capture groups', () => {
      expect(regexExtract('Order #ORD-98765 completed', 'ORD-\\d+')).toBe('ORD-98765');
      expect(
        regexExtract('Item: SKU-4567-XL (In stock)', 'SKU-([0-9]+)-([A-Z]+)', 1)
      ).toBe('4567');
      expect(
        regexExtract('Item: SKU-4567-XL (In stock)', 'SKU-([0-9]+)-([A-Z]+)', 2)
      ).toBe('XL');
      expect(regexExtract('No match here', 'XYZ-\\d+')).toBe('');
    });
  });

  describe('textReplace', () => {
    it('replaces literal strings and regex patterns', () => {
      expect(textReplace('foo bar foo', 'foo', 'baz')).toBe('baz bar baz');
      expect(textReplace('abc 123 def 456', '\\d+', '#', true)).toBe('abc # def #');
    });
  });

  describe('defaultValue', () => {
    it('provides fallback for missing or empty fields', () => {
      expect(defaultValue('', 'N/A')).toBe('N/A');
      expect(defaultValue(null, 'N/A')).toBe('N/A');
      expect(defaultValue(undefined, 0)).toBe(0);
      expect(defaultValue('Existing', 'N/A')).toBe('Existing');
      expect(defaultValue(0, 100)).toBe(0);
    });
  });

  describe('pipeline execution', () => {
    it('chains multiple transforms on a field', () => {
      // e.g. "  Price: $ 1,299.99 / mo  " -> strip_whitespace -> regex_extract -> parse_number
      const result = transformFieldValue('  Price: $ 1,299.99 / mo  ', [
        { op: 'strip_whitespace' },
        { op: 'regex_extract', pattern: '\\$[\\s0-9,.]+' },
        { op: 'parse_number' },
      ]);
      expect(result).toBe(1299.99);
    });

    it('transforms multiple fields in a row', () => {
      const row = {
        title: '   Super   Widget   ',
        price: '$ 1,250.00 / mo',
        sku: 'Product SKU: ABC-9988-X',
        category: 'ELECTRONICS',
      };

      const rules = [
        { field: 'title', transforms: [{ op: 'strip_whitespace' as const }] },
        { field: 'price', transforms: [{ op: 'parse_number' as const }] },
        {
          field: 'sku',
          transforms: [{ op: 'regex_extract' as const, pattern: 'ABC-[0-9]+-[A-Z]' }],
        },
        { field: 'category', transforms: [{ op: 'lowercase' as const }] },
      ];

      const cleaned = transformRow(row, rules);
      expect(cleaned).toEqual({
        title: 'Super Widget',
        price: 1250,
        sku: 'ABC-9988-X',
        category: 'electronics',
      });
    });

    it('applies transforms across an entire dataset', () => {
      const rows = [
        { name: ' Widget A ', price: '$10.50' },
        { name: ' Widget B ', price: '$20.00' },
      ];
      const cleaned = applyFieldTransforms(rows, {
        enabled: true,
        rules: [
          { field: 'name', transforms: [{ op: 'strip_whitespace' }] },
          { field: 'price', transforms: [{ op: 'parse_number' }] },
        ],
      });
      expect(cleaned).toEqual([
        { name: 'Widget A', price: 10.5 },
        { name: 'Widget B', price: 20 },
      ]);
    });

    it('skips transformation when disabled', () => {
      const rows = [{ name: ' Widget A ', price: '$10.50' }];
      const cleaned = applyFieldTransforms(rows, {
        enabled: false,
        rules: [{ field: 'name', transforms: [{ op: 'strip_whitespace' }] }],
      });
      expect(cleaned).toEqual(rows);
    });
  });

  describe('Transform Settings Store & Revision Management', () => {
    let store: DatasetStore;
    let dir: string;
    let template: ExtractionTemplate;

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'transforms-test-'));
      store = new DatasetStore(join(dir, 'test.sqlite'));
      template = store.saveTemplate({
        id: 'tpl-transforms',
        name: 'Products Template',
        sourceUrl: 'https://example.com/products',
        templates: [
          {
            tab: 'default',
            initSteps: [],
            perPageSteps: [
              { id: '1', action: 'data', key: 'title', object: '.title' },
              { id: '2', action: 'data', key: 'price', object: '.price' },
            ],
          },
        ],
        schema: { title: 'string', price: 'number' },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    });

    afterEach(() => {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    });

    it('retrieves default transform settings and template revision', () => {
      const settings = getTransformSettings(store, 'tpl-transforms');
      expect(settings.transforms.enabled).toBe(false);
      expect(settings.transforms.rules).toEqual([]);
      expect(settings.revision).toBe(templateRevision(template));
      expect(settings.fields).toContain('title');
      expect(settings.fields).toContain('price');
    });

    it('saves valid field transforms and updates template revision', () => {
      const rev = templateRevision(template);
      const updated = saveTransformSettings(
        store,
        'tpl-transforms',
        {
          enabled: true,
          rules: [
            {
              field: 'price',
              transforms: [{ op: 'parse_number', decimalSeparator: '.' }],
            },
          ],
        },
        rev
      );

      expect(updated.transforms?.enabled).toBe(true);
      expect(updated.transforms?.rules).toHaveLength(1);
      expect(updated.transforms?.rules[0].field).toBe('price');

      // Persistence check
      const reloaded = store.getTemplate('tpl-transforms');
      expect(reloaded?.transforms?.enabled).toBe(true);
      expect(reloaded?.transforms?.rules[0].field).toBe('price');
    });

    it('rejects save when expected revision does not match', () => {
      expect(() =>
        saveTransformSettings(
          store,
          'tpl-transforms',
          { enabled: true, rules: [] },
          'stale-revision-hash'
        )
      ).toThrow('The template changed. Reopen cleaning settings before saving.');
    });

    it('rejects rules targeting non-existent fields', () => {
      const rev = templateRevision(template);
      expect(() =>
        saveTransformSettings(
          store,
          'tpl-transforms',
          {
            enabled: true,
            rules: [
              {
                field: 'non_existent_column',
                transforms: [{ op: 'strip_whitespace' }],
              },
            ],
          },
          rev
        )
      ).toThrow('Field “non_existent_column” does not exist in this template.');
    });
  });
});

