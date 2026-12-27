import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createSourceParser } from '../../../src/services/codeIndex/parsing/parseWorker.js';
import { extractSymbols, type QueryMatch, type SyntaxNode } from '../../../src/services/codeIndex/parsing/treeSitter/extract.js';
import { grammarFile, grammarFilesToShip } from '../../../src/services/codeIndex/parsing/treeSitter/grammarFiles.js';
import { TREE_SITTER_LANGUAGES } from '../../../src/services/codeIndex/parsing/treeSitter/languages/index.js';

const parse = createSourceParser();
const directories: string[] = [];
afterEach(() => directories.splice(0).forEach(directory => rmSync(directory, { recursive: true, force: true })));
const read = async (path: string, source: string, language: string) => (await parse({ path, source, language, parser: 'tree-sitter' }));
const text = (source: string, symbol: { start: number; end: number }) => source.slice(symbol.start, symbol.end);

describe('Dart', () => {
  it('ends a method where its body ends, though the grammar keeps the body beside the signature', async () => {
    const source = 'class A {\n  int add(int a, int b) {\n    return a + b;\n  }\n  int get size => 3;\n}\n';
    const { symbols } = await read('a.dart', source, 'dart');
    const add = symbols.find(symbol => symbol.qualifiedName === 'A.add')!;
    expect(text(source, add)).toBe('int add(int a, int b) {\n    return a + b;\n  }');
    expect(add).toMatchObject({ line: 2, endLine: 4, parser: 'tree-sitter' });
    expect(text(source, symbols.find(symbol => symbol.qualifiedName === 'A.size')!)).toBe('int get size => 3;');
  });
  it('reads Dart 3 class modifiers and enhanced enums', async () => {
    const source = 'sealed class Shape {}\nfinal class Dot extends Shape {}\nenum Level {\n  low(1);\n  const Level(this.w);\n  final int w;\n  bool get isLow => this == low;\n}\n';
    const names = (await read('a.dart', source, 'dart')).symbols.map(symbol => symbol.qualifiedName);
    expect(names).toEqual(expect.arrayContaining(['Shape', 'Dot', 'Level', 'Level.Level', 'Level.isLow']));
  });
  it('keeps an import statement as written, which the import resolver reads', async () => {
    expect((await read('a.dart', "import 'package:a/b.dart';\nvoid f() {}\n", 'dart')).imports).toEqual(["import 'package:a/b.dart';"]);
  });
});

describe('Swift', () => {
  it('names an extension for the type it extends and an operator function by its operator', async () => {
    const source = 'struct P { var x = 0 }\nextension P: Equatable {\n  static func == (a: P, b: P) -> Bool { a.x == b.x }\n}\n';
    const { symbols } = await read('a.swift', source, 'swift');
    expect(symbols.map(symbol => symbol.qualifiedName)).toEqual(expect.arrayContaining(['P', 'P.x', 'P.==']));
    // The return type is not a function: only the operator names it.
    expect(symbols.some(symbol => symbol.name === 'Bool')).toBe(false);
  });
  it('lists the members of a type but not what is declared inside a function', async () => {
    const source = 'func outer() {\n  let local = 1\n  func inner() {}\n}\nclass C {\n  var a = 0\n  func run() { let temp = 2 }\n}\n';
    const names = (await read('a.swift', source, 'swift')).symbols.map(symbol => symbol.qualifiedName);
    expect(names).toEqual(['outer', 'C', 'C.a', 'C.run']);
  });
});

describe('R', () => {
  it('tells a function, a class and a variable apart by what is assigned', async () => {
    const source = 'K <- 3\nf <- function(x) x\nA <- R6Class("A", public = list())\n';
    const kinds = Object.fromEntries((await read('a.R', source, 'r')).symbols.map(symbol => [symbol.name, symbol.kind]));
    expect(kinds).toEqual({ K: 'VariableDeclaration', f: 'FunctionDeclaration', A: 'ClassDeclaration' });
  });
  it('does not list what is assigned inside a function', async () => {
    expect((await read('a.R', 'f <- function() {\n  g <- function() 1\n  g()\n}\n', 'r')).symbols.map(symbol => symbol.name)).toEqual(['f']);
  });
});

describe('the compiled grammars', () => {
  it('are found in this package, and a host naming the package.json finds them too', () => {
    for (const language of ['swift', 'dart']) {
      const source = TREE_SITTER_LANGUAGES[language]!.grammar;
      expect(source.bundled).toBe(true);
      expect(grammarFile(source)).toMatch(/grammars[\\/]tree-sitter-\w+\.wasm$/);
      expect(grammarFile(source, undefined, resolve('package.json'))).toBe(grammarFile(source));
    }
    expect(grammarFilesToShip(Object.values(TREE_SITTER_LANGUAGES).map(language => language.grammar), resolve('package.json')).map(file => file.name)).toEqual(expect.arrayContaining(['tree-sitter-swift.wasm', 'tree-sitter-dart.wasm', 'tree-sitter-r.wasm']));
  });
  it('are the files grammars/README.md says they are, so a replaced file is noticed', () => {
    const readme = readFileSync(resolve('grammars/README.md'), 'utf8');
    for (const file of ['tree-sitter-swift.wasm', 'tree-sitter-dart.wasm']) {
      const hash = createHash('sha256').update(readFileSync(resolve('grammars', file))).digest('hex');
      expect(readme, file).toContain(`\`${file}\``);
      expect(readme, `${file} hash`).toContain(hash);
    }
  });
  it('fall back to the structural parser, and say so, in a host that ships no grammar files', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'flexcrew-no-grammars-')); directories.push(empty);
    const parsed = await createSourceParser({ grammarDirectory: empty })({ path: 'a.swift', source: 'func run() {\n}\n', language: 'swift', parser: 'tree-sitter' });
    expect(parsed.symbols[0]).toMatchObject({ name: 'run', parser: 'structural' });
  });
});

/** The extent capture is part of the extractor now: a declaration widened to a node beside it must keep its end and its error check. */
describe('@extent in the extractor', () => {
  const source = 'int f()\n{\n  return 1;\n}\n';
  const span = (from: string, to: string): SyntaxNode => {
    const start = source.indexOf(from); const end = source.indexOf(to) + to.length;
    const at = (offset: number) => ({ row: source.slice(0, offset).split('\n').length - 1, column: offset - (source.lastIndexOf('\n', offset - 1) + 1) });
    return { startIndex: start, endIndex: end, startPosition: at(start), endPosition: at(end), hasError: false, isError: false, isMissing: false, children: [] };
  };
  const match = (extent: SyntaxNode): QueryMatch => ({ patternIndex: 0, captures: [{ name: 'definition.function', node: span('int f()', 'int f()') }, { name: 'name', node: span('f', 'f') }, { name: 'extent', node: extent }] });
  it('runs the declaration to the end of the extent', () => {
    const { symbols } = extractSymbols([match(span('{', '}'))], source, 'a.c', 'c');
    expect(text(source, symbols[0]!)).toBe(source.trimEnd());
    expect(symbols[0]).toMatchObject({ line: 1, endLine: 4 });
  });
  it('leaves the declaration out when the extent is broken, as for any other node', () => {
    expect(extractSymbols([match({ ...span('{', '}'), hasError: true, children: [{ ...span('{', '}'), isError: true, hasError: true, children: [] }] })], source, 'a.c', 'c').symbols).toEqual([]);
  });
});
