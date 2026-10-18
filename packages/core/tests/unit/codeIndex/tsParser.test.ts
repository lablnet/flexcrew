import { describe, expect, it } from 'vitest';
import ts from 'typescript';
import { parseCode } from '../../../src/services/codeIndex/parsing/typescript/tsParser.js';

const names = (file: string, source: string) => parseCode(ts, file, source).symbols.map(symbol => `${symbol.kind}:${symbol.qualifiedName}`);

describe('TypeScript and JavaScript declarations', () => {
  it('leaves out variables declared inside a function, and keeps what is declared there that others can reach', () => {
    expect(names('a.ts', 'export function outer() { const local = 1; function inner() { var deep = 2; } class Local { m() { let x = 1; } } return local; }')).toEqual([
      'FunctionDeclaration:outer', 'FunctionDeclaration:outer.inner', 'ClassDeclaration:outer.Local', 'MethodDeclaration:outer.Local.m',
    ]);
    expect(names('a.ts', 'export const handler = () => { const result = 1; return result; };')).toEqual(['FunctionDeclaration:handler']);
    expect(names('a.ts', 'for (const item of items) {}\nif (items) { const block = 1; }\nlet top = 1;')).toEqual(['VariableDeclaration:top']);
  });

  it('reports constructors, namespaces and an unnamed default export', () => {
    expect(names('a.ts', 'export namespace N { export const v = 1; }\nexport class A { constructor(private x: number) {} }\nexport default function () {}')).toEqual([
      'ModuleDeclaration:N', 'VariableDeclaration:N.v', 'ClassDeclaration:A', 'Constructor:A.constructor', 'FunctionDeclaration:default',
    ]);
    expect(names('a.ts', 'export default class {}')).toEqual(['ClassDeclaration:default']);
    expect(names('a.ts', 'export default 42;')).toEqual([]);
  });

  it('reports a constant or property that holds a function as a function', () => {
    expect(names('a.js', 'export const api = { load() { return 1; }, save: async (v) => v, plain: 3, named: function () {} };\nexport class S { static create = () => new S(); count = 0; }')).toEqual([
      'VariableDeclaration:api', 'MethodDeclaration:api.load', 'MethodDeclaration:api.save', 'MethodDeclaration:api.named', 'ClassDeclaration:S', 'MethodDeclaration:S.create', 'PropertyDeclaration:S.count',
    ]);
    expect(names('a.ts', 'export const f = (a: number) => a;\nexport const n = 1;\nexport const g = function () {};')).toEqual(['FunctionDeclaration:f', 'VariableDeclaration:n', 'FunctionDeclaration:g']);
  });

  it('leaves out a function stored in an object inside a function', () => {
    expect(names('a.ts', 'export function run() { return { done: () => 1, other() { return 2; } }; }')).toEqual(['FunctionDeclaration:run', 'MethodDeclaration:run.other']);
  });

  it('gives the signature of a function-valued property without its body', () => {
    const [, save] = parseCode(ts, 'a.js', 'const api = {\n  save: async (v) => {\n    return v;\n  },\n};').symbols;
    expect(save).toMatchObject({ name: 'save', signature: 'save: async (v) =>' });
  });

  it('keeps exact offsets for every kind', () => {
    const source = 'namespace N {\n  export function f() {}\n}\nclass C { constructor() {} }';
    for (const symbol of parseCode(ts, 'a.ts', source).symbols) expect(source.slice(symbol.start, symbol.end)).toMatch(new RegExp(symbol.name === 'constructor' ? '^constructor' : symbol.name));
  });
});
