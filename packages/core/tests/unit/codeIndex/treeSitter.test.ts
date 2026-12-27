import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { INDEX_LANGUAGES } from '../../../src/services/codeIndex/catalog/languages.js';
import { createSourceParser } from '../../../src/services/codeIndex/parsing/parseWorker.js';
import { extractSymbols, type QueryMatch, type SyntaxNode } from '../../../src/services/codeIndex/parsing/treeSitter/extract.js';
import { grammarFile, grammarFilesToShip } from '../../../src/services/codeIndex/parsing/treeSitter/grammarFiles.js';
import { TREE_SITTER_LANGUAGES } from '../../../src/services/codeIndex/parsing/treeSitter/languages/index.js';
import { TreeSitterParser } from '../../../src/services/codeIndex/parsing/treeSitter/treeSitterParser.js';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true })));

/** A syntax node covering `text` in `source`, as the engine would report it. */
function node(source: string, text: string, hasError = false): SyntaxNode {
  const startIndex = source.indexOf(text);
  if (startIndex < 0) throw new Error(`"${text}" is not in the source`);
  const position = (offset: number) => ({ row: source.slice(0, offset).split('\n').length - 1, column: offset - (source.lastIndexOf('\n', offset - 1) + 1) });
  return { startIndex, endIndex: startIndex + text.length, startPosition: position(startIndex), endPosition: position(startIndex + text.length), hasError, isError: false, isMissing: false, children: [] };
}
/** The same node with given children, for declarations that contain an error. */
const withChildren = (base: SyntaxNode, ...children: Array<Partial<SyntaxNode>>): SyntaxNode =>
  ({ ...base, hasError: true, children: children.map(child => ({ ...base, hasError: true, children: [], ...child })) });

function match(patternIndex: number, captures: Record<string, SyntaxNode>): QueryMatch {
  return { patternIndex, captures: Object.entries(captures).map(([name, value]) => ({ name, node: value })) };
}

describe('turning query matches into symbols', () => {
  const source = '@cached\ndef load(path):\n    return 1\n\nclass User:\n    LIMIT = 3\n    def name(self):\n        return 2\n';

  it('reports kind, lines, signature and exact offsets', () => {
    const load = 'def load(path):\n    return 1';
    const parsed = extractSymbols([match(0, { 'definition.function': node(source, load), name: node(source, 'load'), body: node(source, 'return 1') })], source, 'a.py', 'python');
    expect(parsed.symbols).toEqual([expect.objectContaining({ name: 'load', qualifiedName: 'load', kind: 'FunctionDeclaration', line: 2, endLine: 3, signature: 'def load(path):', parser: 'tree-sitter', language: 'python', path: 'a.py' })]);
    expect(source.slice(parsed.symbols[0]!.start, parsed.symbols[0]!.end)).toBe(load);
  });

  it('keeps the wider of two matches for one name, so decorators are included', () => {
    const plain = match(0, { 'definition.function': node(source, 'def load(path):\n    return 1'), name: node(source, 'load') });
    const decorated = match(1, { 'definition.function': node(source, '@cached\ndef load(path):\n    return 1'), name: node(source, 'load') });
    for (const order of [[plain, decorated], [decorated, plain]]) {
      const parsed = extractSymbols(order, source, 'a.py', 'python');
      expect(parsed.symbols).toHaveLength(1);
      expect(parsed.symbols[0]).toMatchObject({ line: 1, endLine: 3 });
    }
  });

  it('lets the later pattern decide the kind when two cover the same range', () => {
    const whole = node(source, 'class User:\n    LIMIT = 3\n    def name(self):\n        return 2');
    const general = match(0, { 'definition.class': whole, name: node(source, 'User') });
    const special = match(3, { 'definition.interface': whole, name: node(source, 'User') });
    expect(extractSymbols([special, general], source, 'a.py', 'python').symbols.map(symbol => symbol.kind)).toEqual(['InterfaceDeclaration']);
  });

  it('qualifies names by the declarations and scopes around them, without reporting a scope', () => {
    const body = 'class User:\n    LIMIT = 3\n    def name(self):\n        return 2';
    const parsed = extractSymbols([
      match(0, { 'definition.function': node(source, 'def name(self):\n        return 2'), name: node(source, 'name') }),
      match(1, { scope: node(source, body), name: node(source, 'User') }),
      match(2, { 'definition.variable': node(source, 'LIMIT = 3'), name: node(source, 'LIMIT') }),
    ], source, 'a.py', 'python');
    expect(parsed.symbols.map(symbol => symbol.qualifiedName)).toEqual(['User.LIMIT', 'User.name']);
  });

  it('leaves out a declaration whose header is broken or whose body is not closed', () => {
    const load = node(source, 'def load(path):\n    return 1');
    const cases = [
      withChildren(load, { isError: true }),
      withChildren(load, { isMissing: true }),
      withChildren(load, { children: [{ ...load, isMissing: true, isError: false, hasError: true, children: [] }] }),
    ];
    for (const broken of cases) expect(extractSymbols([match(0, { 'definition.function': broken, name: node(source, 'load') })], source, 'a.py', 'python').symbols).toEqual([]);
  });

  it('keeps a declaration when only something inside its body cannot be read', () => {
    const load = node(source, 'def load(path):\n    return 1');
    const body = { children: [{ ...load, isError: true, isMissing: false, hasError: true, children: [] }] };
    expect(extractSymbols([match(0, { 'definition.function': withChildren(load, body), name: node(source, 'load') })], source, 'a.py', 'python').symbols).toHaveLength(1);
  });

  it('ignores a match without a name', () => {
    expect(extractSymbols([match(0, { 'definition.class': node(source, 'class User:') })], source, 'a.py', 'python').symbols).toEqual([]);
  });

  it('collects imports once and ends a declaration on the line before a trailing line break', () => {
    const text = 'import os\nimport os\n#define MAX 3\nint x;\n';
    const parsed = extractSymbols([
      match(0, { import: node(text, 'import os') }), match(0, { import: node(text, 'import os') }),
      match(1, { 'definition.variable': node(text, '#define MAX 3\n'), name: node(text, 'MAX') }),
    ], text, 'a.c', 'c');
    expect(parsed.imports).toEqual(['import os']);
    expect(parsed.symbols[0]).toMatchObject({ line: 3, endLine: 3 });
  });
});

describe('grammars', () => {
  const cataloged = INDEX_LANGUAGES.filter(language => language.parser === 'tree-sitter').map(language => language.id);

  it('has a language file for every language cataloged as tree-sitter, and no others', () => {
    expect(Object.keys(TREE_SITTER_LANGUAGES).sort()).toEqual([...cataloged].sort());
  });

  it.each(cataloged)('%s: the installed grammar loads and accepts its query', async id => {
    expect(grammarFile(TREE_SITTER_LANGUAGES[id]!.grammar)).toBeDefined();
    // An empty file parses to no symbols; a query that names a node the grammar lacks would throw.
    await expect(new TreeSitterParser().parse(id, 'empty', '')).resolves.toEqual({ symbols: [], imports: [], identifiers: [] });
  });

  it('lists the engine and every grammar for a host to ship', () => {
    const files = grammarFilesToShip(Object.values(TREE_SITTER_LANGUAGES).map(language => language.grammar), import.meta.url);
    expect(files.map(file => file.name)).toContain('web-tree-sitter.wasm');
    expect(files).toHaveLength(cataloged.length + 1);
  });

  it('falls back to the structural parser, and says so, when a build has no grammar file', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'flexcrew-grammars-')); dirs.push(empty);
    expect(await new TreeSitterParser(empty).parse('python', 'a.py', 'def load():\n    return 1')).toBeUndefined();
    const parsed = await createSourceParser({ grammarDirectory: empty })({ path: 'a.py', source: 'def load():\n    return 1', language: 'python', parser: 'tree-sitter' });
    expect(parsed.symbols[0]).toMatchObject({ name: 'load', parser: 'structural' });
  });
});

describe('real grammars on real syntax', () => {
  const parse = createSourceParser();
  const names = async (path: string, language: string, source: string) =>
    (await parse({ path, source, language, parser: 'tree-sitter' })).symbols.map(symbol => `${symbol.kind.replace('Declaration', '')} ${symbol.qualifiedName}`);

  it('qualifies Rust methods by their impl type and finds every kind of item', async () => {
    expect(await names('a.rs', 'rust', 'pub struct Point(i32, i32);\nimpl Point {\n  pub fn len(&self) -> i32 { 1 }\n}\npub const MAX: i32 = 3;')).toEqual(['Class Point', 'Function Point.len', 'Variable MAX']);
  });

  it('does not take a C type reference or a macro call for a declaration', async () => {
    expect(await names('a.c', 'c', 'struct node *make_node(int v) { return 0; }\nFOR_EACH(x) { run(x); }')).toEqual(['Function make_node']);
  });

  it('keeps a Kotlin class without a body from swallowing what follows, and tells an enum from a class', async () => {
    expect(await names('a.kt', 'kotlin', 'data class User(val name: String)\nenum class Mode { A }\nfun greet(u: User): String { return u.name }')).toEqual(['Class User', 'Enum Mode', 'Variable Mode.A', 'Function greet']);
  });

  it('reads Haskell names that end in a prime', async () => {
    expect(await names('a.hs', 'haskell', "import Data.List (foldl')\n\ntotal xs = foldl' (+) 0 xs\ndouble x = x * 2\n")).toEqual(['Function total', 'Function double']);
  });

  it('names a generic Go function by its name', async () => {
    expect(await names('a.go', 'go', 'package x\nfunc Map[T any, U any](items []T, f func(T) U) []U { return nil }')).toEqual(['Function Map']);
  });

  it('never indexes variables inside a function body', async () => {
    expect(await names('a.py', 'python', 'def load():\n    text = 1\n    return text')).toEqual(['Function load']);
    expect(await names('a.go', 'go', 'package x\nfunc run() { value := 1; _ = value }')).toEqual(['Function run']);
  });

  it('keeps a class when one of its members uses syntax the grammar cannot read', async () => {
    expect(await names('a.kt', 'kotlin', 'interface Repo<T> { fun find(id: Int): T?; val size: Int }')).toEqual(['Interface Repo', 'Function Repo.find', 'Variable Repo.size']);
  });

  it('leaves out a function whose body is never closed', async () => {
    expect(await names('a.cpp', 'cpp', 'int good() { return 0; }\nint incomplete() { return 1;')).toEqual(['Function good']);
  });

  it('keeps the complete declarations of a file that has a syntax error elsewhere', async () => {
    expect(await names('a.py', 'python', 'def good():\n    return 1\n\ndef broken(:\n    return 2\n\ndef also_good():\n    return 3\n')).toEqual(['Function good', 'Function also_good']);
  });
});

describe('Windows line endings', () => {
  it('give every corpus file the same symbols and names as Unix line endings, at the same offsets', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { languageForPath } = await import('../../../src/services/codeIndex/catalog/languages.js');
    const { parseAnnotatedSource } = await import('../../../src/services/codeIndex/benchmark/accuracy.js');
    const { CORPUS_DIRECTORY } = await import('./accuracy/measure.js');
    const parse = createSourceParser();
    let compared = 0;
    for (const file of readdirSync(CORPUS_DIRECTORY).sort()) {
      const language = languageForPath(file);
      if (language?.parser !== 'tree-sitter') continue;
      const unix = parseAnnotatedSource(readFileSync(join(CORPUS_DIRECTORY, file), 'utf8').replace(/\r\n/g, '\n')).source;
      const windows = unix.replace(/\n/g, '\r\n');
      const [a, b] = await Promise.all([unix, windows].map(source => parse({ path: file, source, language: language.id, parser: language.parser })));
      expect(b.symbols.map(s => `${s.kind} ${s.qualifiedName} ${s.line}-${s.endLine}`), file).toEqual(a.symbols.map(s => `${s.kind} ${s.qualifiedName} ${s.line}-${s.endLine}`));
      expect([...b.identifiers].sort(), file).toEqual([...a.identifiers].sort());
      // Offsets point into the file as written, so a symbol's source is read from the CRLF text itself.
      b.symbols.forEach((symbol, index) => expect(windows.slice(symbol.start, symbol.end).replace(/\r/g, ''), `${file} ${symbol.name}`).toBe(unix.slice(a.symbols[index]!.start, a.symbols[index]!.end)));
      compared++;
    }
    expect(compared).toBeGreaterThan(10);
  }, 120_000);
});
