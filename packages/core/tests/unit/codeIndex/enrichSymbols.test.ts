import { describe, expect, it } from 'vitest';
import { enrichSymbols, isExported, stableIds, symbolDepth } from '../../../src/services/codeIndex/indexing/enrichSymbols.js';
import type { RawSymbol } from '../../../src/services/codeIndex/types.js';

function raw(path: string, qualifiedName: string, extra: Partial<RawSymbol> = {}): RawSymbol {
  const name = qualifiedName.split('.').pop()!;
  return { id: 'parser-id', path, name, qualifiedName, kind: 'FunctionDeclaration', signature: `function ${name}()`, start: 0, end: 10, line: 1, endLine: 1, ...extra };
}

describe('stable ids', () => {
  it('do not change when the body or the position changes, and do when the declaration is renamed or moved', () => {
    const before = stableIds('a.ts', [raw('a.ts', 'load', { start: 0, end: 20 }), raw('a.ts', 'Queue.push', { start: 30, end: 60 })]);
    const edited = stableIds('a.ts', [raw('a.ts', 'load', { start: 40, end: 400, signature: 'function load(path: string)' }), raw('a.ts', 'Queue.push', { start: 500, end: 600 })]);
    expect(edited).toEqual(before);
    expect(stableIds('a.ts', [raw('a.ts', 'loadAll')])[0]).not.toBe(before[0]);
    expect(stableIds('b.ts', [raw('b.ts', 'load')])[0]).not.toBe(before[0]);
    expect(stableIds('a.ts', [raw('a.ts', 'load', { kind: 'ClassDeclaration' })])[0]).not.toBe(before[0]);
    expect(before[0]).toMatch(/^[0-9a-f]{24}$/);
  });

  it('tell overloads apart by signature, and equal ones by order, and end the first overload when a second appears', () => {
    const one = stableIds('a.ts', [raw('a.ts', 'f', { signature: 'function f(a: string)' })]);
    const two = stableIds('a.ts', [raw('a.ts', 'f', { signature: 'function f(a: string)' }), raw('a.ts', 'f', { signature: 'function f(a: number)' })]);
    expect(new Set(two).size).toBe(2);
    expect(two[0]).not.toBe(one[0]);
    const swapped = stableIds('a.ts', [raw('a.ts', 'f', { signature: 'function f(a: number)' }), raw('a.ts', 'f', { signature: 'function f(a: string)' })]);
    expect(swapped).toEqual([two[1], two[0]]);
    const same = stableIds('a.ts', [raw('a.ts', 'g'), raw('a.ts', 'g'), raw('a.ts', 'g')]);
    expect(new Set(same).size).toBe(3);
  });
});

describe('what is stored about a symbol', () => {
  it('counts the declarations that contain it', () => {
    expect(['a', 'A.b', 'A.B.c', 'Foo::Bar.baz'].map(name => symbolDepth({ name: name.split('.').pop()!, qualifiedName: name }))).toEqual([0, 1, 2, 1]);
  });

  it.each([
    ['typescript', 'export function f()', 'f', 0, true], ['typescript', 'function f()', 'f', 0, false], ['typescript', 'private run()', 'run', 1, false], ['typescript', 'push(item: T)', 'push', 1, true], ['typescript', '#secret()', '#secret', 1, false],
    ['python', 'def load()', 'load', 0, true], ['python', 'def _load()', '_load', 0, false], ['python', 'def __init__(self)', '__init__', 1, true],
    ['go', 'func Run()', 'Run', 0, true], ['go', 'func run()', 'run', 0, false],
    ['rust', 'pub fn run()', 'run', 0, true], ['rust', 'fn run()', 'run', 0, false],
    ['java', 'public void run()', 'run', 1, true], ['java', 'private void run()', 'run', 1, false], ['kotlin', 'internal fun run()', 'run', 0, false], ['csharp', 'protected void Run()', 'Run', 1, false],
    ['dart', 'void run()', 'run', 0, true], ['dart', 'void _run()', '_run', 0, false], ['c', 'int run(void)', 'run', 0, true], ['c', 'static int run(void)', 'run', 0, false],
    ['lua', 'function run()', 'run', 0, true], ['lua', 'local function run()', 'run', 0, false], ['ruby', 'def run', 'run', 0, true], ['haskell', 'run x', 'run', 0, true],
  ] as const)('%s: "%s" is exported = %s', (language, signature, name, depth, exported) => expect(isExported(language, { name, signature, depth })).toBe(exported));

  it('fills in language, parser, category, depth and a stable id', () => {
    const [symbol] = enrichSymbols('src/billing.py', [raw('src/billing.py', 'Invoice.total', { kind: 'FunctionDeclaration', signature: 'def total(self)' })]);
    expect(symbol).toMatchObject({ language: 'python', parser: 'tree-sitter', category: 'function', depth: 1, exported: true, name: 'total', qualifiedName: 'Invoice.total' });
    expect(symbol!.id).toMatch(/^[0-9a-f]{24}$/);
    const [variable] = enrichSymbols('a.swift', [raw('a.swift', 'x', { kind: 'VariableDeclaration' })]);
    expect(variable).toMatchObject({ language: 'swift', parser: 'tree-sitter', category: 'variable' });
    expect(enrichSymbols('a.ts', [raw('a.ts', 'f', { language: 'javascript', parser: 'typescript' })])[0]).toMatchObject({ language: 'javascript', parser: 'typescript' });
  });
});
