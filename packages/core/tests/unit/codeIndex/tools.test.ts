import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Workspace } from '../../../src/workspace/Workspace.js';
import { CoreTool } from '../../../src/tools/base.js';
import { CodeIndexTool } from '../../../src/tools/search/codeIndex.js';
import { SymbolSearchTool } from '../../../src/tools/search/symbolSearch.js';
import { controlCodeIndex, shutdownCodeIndexes } from '../../../src/services/codeIndex/runtime.js';

describe('CodeIndexTool and SymbolSearchTool', () => {
  let root: string;
  let home: string;
  let prevHome: string | undefined;
  let prevEnabled: string | undefined;
  let ws: Workspace;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'flexcrew-code-index-tools-'));
    home = mkdtempSync(join(tmpdir(), 'flexcrew-code-index-home-'));
    prevHome = process.env.FLEXCREW_HOME;
    prevEnabled = process.env.FLEXCREW_CODE_INDEX_ENABLED;
    process.env.FLEXCREW_HOME = home;
    process.env.FLEXCREW_CODE_INDEX_ENABLED = 'true';

    writeFileSync(join(root, 'math.ts'), 'export interface CalcOptions { precision: number; }\nexport function computeInvoiceTotal(value: number, opts: CalcOptions): number {\n  return Number(value.toFixed(opts.precision));\n}\n');
    writeFileSync(join(root, 'caller.ts'), "import { computeInvoiceTotal } from './math.js';\nexport function runBilling() { return computeInvoiceTotal(12.345, { precision: 2 }); }\n");

    ws = new Workspace(root);
    CoreTool.setWorkspace(ws);
  });

  afterEach(async () => {
    await shutdownCodeIndexes();
    if (prevHome === undefined) delete process.env.FLEXCREW_HOME; else process.env.FLEXCREW_HOME = prevHome;
    if (prevEnabled === undefined) delete process.env.FLEXCREW_CODE_INDEX_ENABLED; else process.env.FLEXCREW_CODE_INDEX_ENABLED = prevEnabled;
    rmSync(root, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  });

  it('returns status without requiring an active index and refuses other actions when disabled', async () => {
    process.env.FLEXCREW_CODE_INDEX_ENABLED = 'false';
    const tool = new CodeIndexTool();
    const status = JSON.parse(await tool._call({ action: 'status', max_chars: 24000, max_tokens: 3000 }));
    expect(status.state).toBe('disabled');
    expect(await tool._call({ action: 'outline', path: 'math.ts', max_chars: 24000, max_tokens: 3000 })).toContain('disabled');
  });

  it('validates required fields for outline, imports, references, source and context', async () => {
    const tool = new CodeIndexTool();
    expect(await tool._call({ action: 'outline', max_chars: 24000, max_tokens: 3000 })).toBe('Specify path.');
    expect(await tool._call({ action: 'imports', max_chars: 24000, max_tokens: 3000 })).toBe('Specify path.');
    expect(await tool._call({ action: 'references', max_chars: 24000, max_tokens: 3000 })).toBe('Specify symbol_id or name.');
    expect(await tool._call({ action: 'source', max_chars: 24000, max_tokens: 3000 })).toBe('Specify symbol_id.');
  });

  it('supports indexed symbol_search and code_index outline, source, context, imports, importers, and references', async () => {
    await controlCodeIndex(ws, 'enable');
    const searchTool = new SymbolSearchTool();
    const indexTool = new CodeIndexTool();

    const searchRaw = await searchTool._call({ query: 'computeInvoiceTotal', kind: 'function', language: 'typescript', exported: true });
    const search = JSON.parse(searchRaw);
    expect(search.engine).toBe('index');
    expect(search.symbols[0]?.name).toBe('computeInvoiceTotal');
    // The parser is named only when it is the simpler one: that is the case a reader must know about.
    expect(search.symbols[0]).not.toHaveProperty('parser');
    expect(search.symbols[0].signature.length).toBeLessThanOrEqual(200);
    const id = search.symbols[0].id as string;

    const outline = JSON.parse(await indexTool._call({ action: 'outline', path: 'math.ts', max_chars: 24000, max_tokens: 3000 }));
    expect(outline.symbols.map((s: { name: string }) => s.name)).toContain('computeInvoiceTotal');

    const source = await indexTool._call({ action: 'source', symbol_id: id, max_chars: 24000, max_tokens: 3000 });
    expect(source).toContain('math.ts:2-4');
    expect(source).toContain('value.toFixed(opts.precision)');

    const context = JSON.parse(await indexTool._call({ action: 'context', symbol_id: id, max_chars: 24000, max_tokens: 3000 }));
    expect(context.anchor).toBe(id);
    expect(context.snippets.some((s: { symbol: { name: string } }) => s.symbol.name === 'CalcOptions')).toBe(true);

    const imports = JSON.parse(await indexTool._call({ action: 'imports', path: 'caller.ts', max_chars: 24000, max_tokens: 3000 }));
    expect(imports.resolved.map((r: { path: string }) => r.path)).toContain('math.ts');

    const importers = JSON.parse(await indexTool._call({ action: 'importers', path: 'math.ts', max_chars: 24000, max_tokens: 3000 }));
    expect(importers.importers.map((r: { path: string }) => r.path)).toContain('caller.ts');

    const references = JSON.parse(await indexTool._call({ action: 'references', symbol_id: id, max_chars: 24000, max_tokens: 3000 }));
    expect(references.files.some((f: { path: string; via: string; lines: unknown[] }) => f.path === 'caller.ts' && f.via === 'imports-definition' && f.lines.length > 0)).toBe(true);
    expect(references.definition).toMatch(/^math\.ts:\d+$/);
  });

  describe('definition: a function by name in one call', () => {
    const ask = (input: { name?: string; path?: string }) => new CodeIndexTool()._call({ action: 'definition', max_chars: 24000, max_tokens: 3000, ...input });

    it('returns the best match with its source and nothing else when the name is declared once', async () => {
      await controlCodeIndex(ws, 'enable');
      const reply = await ask({ name: 'computeInvoiceTotal' });
      expect(reply).toMatch(/^math\.ts:2-4 revision:[0-9a-f]{16}\n/);
      expect(reply).toContain('export function computeInvoiceTotal');
      expect(reply).not.toContain('Also declared');
      expect(reply).not.toContain('Closest match');
    });

    it('finds it by another way of writing the name and says it was the closest match', async () => {
      await controlCodeIndex(ws, 'enable');
      const reply = await ask({ name: 'compute invoice total' });
      expect(reply).toContain('export function computeInvoiceTotal');
      expect(reply).toContain("Closest match for 'compute invoice total'.");
    });

    it('lists the other places the same name is declared', async () => {
      writeFileSync(join(root, 'copy.ts'), 'export function computeInvoiceTotal(): number { return 0; }\n');
      await controlCodeIndex(ws, 'enable');
      const reply = await ask({ name: 'computeInvoiceTotal' });
      expect(reply).toMatch(/Also declared: (math|copy)\.ts:\d+\./);
      const narrowed = await ask({ name: 'computeInvoiceTotal', path: 'copy.ts' });
      expect(narrowed).toMatch(/^copy\.ts:1-1 /);
    });

    it('says so when nothing matches, and when no name was given', async () => {
      await controlCodeIndex(ws, 'enable');
      expect(await ask({ name: 'qzxvwjk' })).toBe("No symbol found for 'qzxvwjk'. Use text_search.");
      expect(await ask({})).toBe('Specify name.');
    });
  });

  it('falls back to regex search in SymbolSearchTool when indexing is disabled', async () => {
    process.env.FLEXCREW_CODE_INDEX_ENABLED = 'false';
    const searchTool = new SymbolSearchTool();
    const raw = await searchTool._call({ query: 'computeInvoiceTotal' });
    expect(raw).not.toContain('"engine":"index"');
    expect(raw).toContain('math.ts');
  });
});
