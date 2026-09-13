import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readJsonFile } from '../../src/services/workspace/jsonFileStore.js';

describe('readJsonFile with a corrupt file', () => {
  it('sets the file aside before returning the fallback, so a later save cannot destroy it', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'json-corrupt-'));
    const file = path.join(dir, 'store.json');
    fs.writeFileSync(file, '{"half":');
    expect(readJsonFile(file, { fallback: { empty: true } })).toEqual({ empty: true });
    expect(fs.existsSync(file)).toBe(false);
    const kept = fs.readdirSync(dir).filter(name => name.startsWith('store.json.corrupt-'));
    expect(kept).toHaveLength(1);
    expect(fs.readFileSync(path.join(dir, kept[0]!), 'utf8')).toBe('{"half":');
  });
  it('leaves the file alone when the caller wants the error', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'json-corrupt-'));
    const file = path.join(dir, 'store.json');
    fs.writeFileSync(file, 'nope');
    expect(() => readJsonFile(file, { fallback: {}, throwOnCorrupt: true })).toThrow();
    expect(fs.readFileSync(file, 'utf8')).toBe('nope');
  });
});
