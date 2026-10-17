import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import ts from 'typescript';
import { parseAnnotatedSource } from '../../../src/services/codeIndex/benchmark/accuracy.js';
import { languageForPath } from '../../../src/services/codeIndex/catalog/languages.js';
import { createSourceParser } from '../../../src/services/codeIndex/parsing/parseWorker.js';
import { IdentifierCollector, MAX_IDENTIFIERS, isIdentifierNode } from '../../../src/services/codeIndex/parsing/identifiers.js';
import { parseCode } from '../../../src/services/codeIndex/parsing/typescript/tsParser.js';
import { CORPUS_DIRECTORY } from './accuracy/measure.js';

describe('collecting names', () => {
  it('keeps each name once, drops short ones and anything that is not an identifier', () => {
    const names = new IdentifierCollector();
    for (const text of ['load', 'load', 'ab', 'x', '', 'naïve', '_x_', '$el', '1abc', 'a-b', 'with space', 'x'.repeat(201)]) names.add(text);
    expect(names.toArray()).toEqual(['load', 'naïve', '_x_', '$el']);
  });

  it('stops at a limit, so a generated file cannot fill the index', () => {
    const names = new IdentifierCollector();
    for (let i = 0; i < MAX_IDENTIFIERS + 50; i++) names.add(`name${i}`);
    expect(names.toArray()).toHaveLength(MAX_IDENTIFIERS);
  });

  it('takes the grammar node types that hold names and no others', () => {
    for (const type of ['identifier', 'type_identifier', 'field_identifier', 'namespace_identifier', 'package_identifier', 'property_identifier', 'name', 'variable', 'constructor', 'constant', 'module_id']) expect(isIdentifierNode(type), type).toBe(true);
    for (const type of ['string_content', 'comment', 'primitive_type', 'self', 'true', 'integer', 'identifier_list', 'heredoc_start', 'keyword']) expect(isIdentifierNode(type), type).toBe(false);
  });
});

describe('the names a parser reports for real code', () => {
  it('include every declaration of the marked corpus, and nothing from strings, comments or keywords', async () => {
    const parse = createSourceParser();
    let checked = 0;
    for (const file of readdirSync(CORPUS_DIRECTORY).sort()) {
      const language = languageForPath(file)!;
      const annotated = parseAnnotatedSource(readFileSync(join(CORPUS_DIRECTORY, file), 'utf8'));
      const names = new Set((await parse({ path: file, source: annotated.source, language: language.id, parser: language.parser })).identifiers);
      for (const expected of annotated.expected) {
        // `constructor`, Swift's `init` and an unnamed default export are reported under a name the source never writes as an identifier.
        if (expected.optional || ['constructor', 'default', 'init'].includes(expected.name) || expected.name.length < 3 || !/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(expected.name)) continue;
        expect(names.has(expected.name), `${file}: ${expected.name}`).toBe(true);
        checked++;
      }
      // The samples hide `fake` and `hidden` declarations in strings, comments and heredocs.
      for (const hidden of ['fake', 'hidden', 'also_fake', 'Fake']) expect(names.has(hidden), `${file}: ${hidden} is only in a string or comment`).toBe(false);
      // Keywords are not names, except for the languages read by our own tokenizer, which does not tell them apart.
      if (language.parser !== 'structural') for (const keyword of ['def', 'fn', 'func', 'fun', 'function', 'class', 'struct', 'return', 'import']) expect(names.has(keyword), `${file}: ${keyword}`).toBe(false);
    }
    expect(checked).toBeGreaterThan(150);
  }, 60_000);
});

describe('TypeScript and JavaScript', () => {
  it('reports names but not the text of strings or comments, and the tags of JSX', () => {
    const { identifiers } = parseCode(ts, 'a.tsx', '// secretNote\nconst message = "hiddenString";\nexport function View() { return <Panel title={message}>{helper(this.#count)}</Panel>; }');
    expect(identifiers).toEqual(expect.arrayContaining(['message', 'View', 'Panel', 'title', 'helper']));
    for (const absent of ['secretNote', 'hiddenString', 'const', 'export', 'function', 'return']) expect(identifiers).not.toContain(absent);
  });

  it('counts require and dynamic import calls as imports, and ignores other calls', () => {
    const { imports } = parseCode(ts, 'a.js', "import a from './a.js';\nexport * from './re.js';\nconst fs = require('node:fs');\nconst lazy = () => import('./lazy.js');\nrequire(variable);\nrequire('x', 1);\nobj.require('nope');\nimport(`./template`);");
    expect(imports).toEqual(['./a.js', './re.js', 'node:fs', './lazy.js', 'x', './template']);
  });
});
