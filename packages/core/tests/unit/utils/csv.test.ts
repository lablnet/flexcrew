import { describe, expect, it } from 'vitest';
import {
  parseCsv,
  detectCsvDelimiter,
  escapeCsvField,
  formatCsvRow,
  formatCsv,
  formatCsvRecords,
} from '../../../src/utils/csv.js';

describe('CSV utility', () => {
  describe('parseCsv', () => {
    it('parses standard comma-separated values', () => {
      const input = 'a,b,c\n1,2,3\n4,5,6';
      expect(parseCsv(input)).toEqual([
        ['a', 'b', 'c'],
        ['1', '2', '3'],
        ['4', '5', '6'],
      ]);
    });

    it('handles quoted values with commas and escaped quotes', () => {
      const input = 'name,notes\n"Smith, John","He said ""Hello!"""\n"Doe, Jane","Single row"';
      expect(parseCsv(input)).toEqual([
        ['name', 'notes'],
        ['Smith, John', 'He said "Hello!"'],
        ['Doe, Jane', 'Single row'],
      ]);
    });

    it('handles embedded newlines within quoted fields', () => {
      const input = 'id,description\n1,"Line one\nLine two"\n2,"Simple"';
      expect(parseCsv(input)).toEqual([
        ['id', 'description'],
        ['1', 'Line one\nLine two'],
        ['2', 'Simple'],
      ]);
    });

    it('handles CRLF line breaks', () => {
      const input = 'a,b\r\n1,2\r\n3,4';
      expect(parseCsv(input)).toEqual([
        ['a', 'b'],
        ['1', '2'],
        ['3', '4'],
      ]);
    });

    it('strips UTF-8 BOM', () => {
      const input = '\uFEFFcol1,col2\nval1,val2';
      expect(parseCsv(input)).toEqual([
        ['col1', 'col2'],
        ['val1', 'val2'],
      ]);
    });

    it('supports custom delimiters (tab, semicolon)', () => {
      const tsv = 'a\tb\tc\n1\t2\t3';
      expect(parseCsv(tsv, { delimiter: '\t' })).toEqual([
        ['a', 'b', 'c'],
        ['1', '2', '3'],
      ]);

      const ssv = 'a;b;c\n1;2;3';
      expect(parseCsv(ssv, { delimiter: ';' })).toEqual([
        ['a', 'b', 'c'],
        ['1', '2', '3'],
      ]);
    });

    it('throws error for unclosed quotes', () => {
      expect(() => parseCsv('a,b\n1,"unclosed')).toThrow('Unclosed CSV quote.');
    });

    it('throws error for malformed quoting', () => {
      expect(() => parseCsv('a,b\n1,abc"def')).toThrow('Malformed CSV quoting.');
    });
  });

  describe('detectCsvDelimiter', () => {
    it('detects comma delimiter', () => {
      const text = 'date,description,amount\n2026-01-01,Test,100\n2026-01-02,Test 2,200';
      expect(detectCsvDelimiter(text)).toBe(',');
    });

    it('detects tab delimiter', () => {
      const text = 'date\tdescription\tamount\n2026-01-01\tTest\t100\n2026-01-02\tTest 2\t200';
      expect(detectCsvDelimiter(text)).toBe('\t');
    });

    it('detects semicolon delimiter', () => {
      const text = 'date;description;amount\n2026-01-01;Test;100\n2026-01-02;Test 2;200';
      expect(detectCsvDelimiter(text)).toBe(';');
    });
  });

  describe('escapeCsvField', () => {
    it('leaves plain strings unquoted', () => {
      expect(escapeCsvField('hello')).toBe('hello');
      expect(escapeCsvField(123)).toBe('123');
    });

    it('quotes strings with delimiters or special characters', () => {
      expect(escapeCsvField('hello, world')).toBe('"hello, world"');
      expect(escapeCsvField('hello "world"')).toBe('"hello ""world"""');
      expect(escapeCsvField('hello\nworld')).toBe('"hello\nworld"');
    });

    it('formats dates and objects', () => {
      const date = new Date('2026-01-01T00:00:00.000Z');
      expect(escapeCsvField(date)).toBe('2026-01-01T00:00:00.000Z');
      expect(escapeCsvField({ a: 1 })).toBe('"{""a"":1}"');
    });

    it('formats null and undefined as empty strings', () => {
      expect(escapeCsvField(null)).toBe('');
      expect(escapeCsvField(undefined)).toBe('');
    });
  });

  describe('formatCsv & formatCsvRecords', () => {
    it('formats 2D array into CSV text', () => {
      const headers = ['Name', 'Location', 'Age'];
      const rows = [
        ['Alice', 'New York, NY', 30],
        ['Bob', 'London', 25],
      ];
      const output = formatCsv(headers, rows);
      expect(output).toBe('Name,Location,Age\nAlice,"New York, NY",30\nBob,London,25');

      // Roundtrip test
      expect(parseCsv(output)).toEqual([
        ['Name', 'Location', 'Age'],
        ['Alice', 'New York, NY', '30'],
        ['Bob', 'London', '25'],
      ]);
    });

    it('formats object records into CSV text', () => {
      const records = [
        { id: 1, name: 'Alpha', value: '10,00' },
        { id: 2, name: 'Beta', value: '20,00' },
      ];
      const output = formatCsvRecords(records);
      expect(parseCsv(output)).toEqual([
        ['id', 'name', 'value'],
        ['1', 'Alpha', '10,00'],
        ['2', 'Beta', '20,00'],
      ]);
    });
  });
});

