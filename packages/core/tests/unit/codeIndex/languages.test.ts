import { describe, expect, it } from 'vitest';
import { parseInWorker } from '../../../src/services/codeIndex/parserWorker.js';
import { INDEX_LANGUAGES, languageForPath } from '../../../src/services/codeIndex/languages.js';
import { CODE_EXTENSIONS } from '../../../src/services/codeIndex/parser.js';
import { LANGUAGE_FIXTURES } from './languageFixtures.js';

describe('multi-language structural indexing', () => {
  it.each(LANGUAGE_FIXTURES)('$language: retrieves exact source and skips strings containing fake declarations', async fixture => {
    const prefix = 'prefix' in fixture ? fixture.prefix : '';
    const source = prefix + fixture.target + fixture.suffix;
    const parsed = await parseInWorker(fixture.file, source);
    const symbol = parsed.symbols.find(symbol => symbol.name === fixture.name);
    expect(symbol, JSON.stringify(parsed)).toBeDefined();
    expect(source.slice(symbol!.start, symbol!.end)).toBe(fixture.target);
    expect(symbol!.parser).toBe('structural');
    expect(symbol!.language).toBe(fixture.language);
    expect(parsed.symbols.some(symbol => symbol.name.toLowerCase() === 'fake')).toBe(false);
  });

  it('advertises every declared extension consistently', () => {
    for (const language of INDEX_LANGUAGES) {
      for (const extension of language.extensions) {
        const file = `src/example.${extension}`;
        expect(languageForPath(file)?.id).toBe(language.id);
        expect(CODE_EXTENSIONS.test(file)).toBe(true);
      }
    }
    expect(languageForPath('source.unknown')).toBeUndefined();
  });

  it('does not mistake block and line comments for declarations', async () => {
    const parsed = await parseInWorker('sample.rs', '// fn fake() {}\n/* fn hidden() {} /* nested */ */\nfn real() { let message = "}"; }');
    expect(parsed.symbols.map(symbol => symbol.name)).toEqual(['real']);
  });

  it('keeps Rust lifetimes and generic functions intact', async () => {
    const source = "pub fn borrow<'a>(name: &'a str) -> &'a str { name }";
    const parsed = await parseInWorker('sample.rs', source);
    expect(parsed.symbols.find(symbol => symbol.name === 'borrow')).toMatchObject({ start: 0, end: source.length });
  });

  it('recognizes Go structs and receiver methods', async () => {
    const parsed = await parseInWorker('sample.go', 'type Worker struct { Name string }\nfunc (w Worker) Run() string { return w.Name }');
    expect(parsed.symbols.map(symbol => symbol.name)).toEqual(['Worker', 'Run']);
  });

  it('does not turn calls inside control flow into function definitions', async () => {
    const source = 'int real(int x) { if (check(x)) { execute(x); } return x; }\nSOME_MACRO(x) { execute(x); }';
    const parsed = await parseInWorker('sample.cpp', source);
    expect(parsed.symbols.map(symbol => symbol.name)).toEqual(['real']);
  });

  it('keeps Python nested methods scoped and excludes triple-quoted fake code', async () => {
    const source = 'class Worker:\n    """def fake():\n        pass\n    """\n    async def run(self):\n        return 1\n\ndef next_one():\n    return 2';
    const parsed = await parseInWorker('sample.py', source);
    expect(parsed.symbols.map(symbol => symbol.qualifiedName)).toEqual(['Worker', 'Worker.run', 'next_one']);
  });

  it('keeps multiline Python parameters and nested blocks inside the declaration', async () => {
    const target = 'def greet(\n    name: str,\n) -> str:\n    if name:\n        return name\n    return "guest"';
    const source = target + '\n\ndef next_one():\n    return 2';
    const parsed = await parseInWorker('sample.py', source);
    const symbol = parsed.symbols.find(symbol => symbol.name === 'greet')!;
    expect(source.slice(symbol.start, symbol.end)).toBe(target);
  });

  it('keeps Ruby symbols and heredocs out of block matching', async () => {
    const source = 'def render\n  kind = :end\n  value = <<~TEXT\nend def fake\nTEXT\n  kind\nend';
    const parsed = await parseInWorker('sample.rb', source);
    expect(parsed.symbols.map(symbol => symbol.name)).toEqual(['render']);
    expect(parsed.symbols[0]?.end).toBe(source.length);
  });

  it('keeps Lua long strings and comments out of block matching', async () => {
    const source = '--[=[ function fake() end ]=]\nfunction render()\n  return [==[end function fake()]==]\nend';
    const parsed = await parseInWorker('sample.lua', source);
    expect(parsed.symbols.map(symbol => symbol.name)).toEqual(['render']);
    expect(parsed.symbols[0]?.end).toBe(source.length);
  });

  it('keeps PHP heredoc braces out of function matching', async () => {
    const source = '<?php\nfunction render() {\n  return <<<TEXT\n} function fake() {}\nTEXT;\n}';
    const parsed = await parseInWorker('sample.php', source);
    expect(parsed.symbols.map(symbol => symbol.name)).toEqual(['render']);
    expect(source.slice(parsed.symbols[0]!.start, parsed.symbols[0]!.end)).toBe(source.slice(6));
  });

  it.each([
    ['sample.cpp', 'int incomplete() { return 1;'],
    ['sample.rb', 'def incomplete\n  1'],
    ['sample.lua', 'function incomplete()\n  return 1'],
  ])('omits unclosed declarations in %s instead of returning partial bodies', async (file, source) => {
    expect((await parseInWorker(file, source)).symbols).toEqual([]);
  });
});
