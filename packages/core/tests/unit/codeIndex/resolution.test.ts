import { describe, expect, it } from 'vitest';
import { buildImportGraph } from '../../../src/services/codeIndex/resolution/graph.js';
import { canResolveImports, resolveImports } from '../../../src/services/codeIndex/resolution/imports.js';
import { PathIndex, dirname, joinPath, nearest } from '../../../src/services/codeIndex/resolution/pathIndex.js';
import { findWordLines, isCommentLine, isPlainName } from '../../../src/services/codeIndex/resolution/references.js';

const resolve = (from: string, language: string, imports: string[], files: string[]) => {
  const result = resolveImports(from, language, imports, new PathIndex([from, ...files]));
  return { resolved: result.resolved.map(item => item.path), kinds: [...new Set(result.resolved.map(item => item.kind))], external: result.external };
};

describe('paths', () => {
  it('joins, climbs and refuses to leave the project', () => {
    expect(joinPath('src/a', '../b/./c.ts')).toBe('src/b/c.ts');
    expect(joinPath('', './x')).toBe('x');
    expect(joinPath('src', '../../x')).toBeUndefined();
    expect(dirname('a/b/c.ts')).toBe('a/b');
    expect(dirname('c.ts')).toBe('');
  });

  it('finds files by the end of their path, whole segments only', () => {
    const index = new PathIndex(['src/util/queue.ts', 'src/queue.ts', 'src/myqueue.ts', 'lib/util/queue.ts', 'queue.ts']);
    expect(index.endingWith('queue.ts').sort()).toEqual(['lib/util/queue.ts', 'queue.ts', 'src/queue.ts', 'src/util/queue.ts']);
    expect(index.endingWith('util/queue.ts').sort()).toEqual(['lib/util/queue.ts', 'src/util/queue.ts']);
    expect(index.endingWith('./queue.ts')).toContain('queue.ts');
    expect(new PathIndex(['lib/myutil/queue.ts', 'lib/util/queue.ts']).endingWith('util/queue.ts')).toEqual(['lib/util/queue.ts']);
    expect(index.filesIn('src')).toEqual(['src/queue.ts', 'src/myqueue.ts']);
    expect(index.directoriesEndingWith('util').sort()).toEqual(['lib/util', 'src/util']);
  });

  it('picks the nearest of several files and none when two are equally near', () => {
    expect(nearest('src/a/x.ts', ['lib/m.ts', 'src/a/m.ts'])).toBe('src/a/m.ts');
    expect(nearest('src/a/x.ts', ['lib/m.ts', 'docs/m.ts'])).toBeUndefined();
    expect(nearest('x.ts', ['only.ts'])).toBe('only.ts');
  });
});

describe('TypeScript and JavaScript imports', () => {
  const files = ['src/a.ts', 'src/b.tsx', 'src/util/index.ts', 'src/data.json', 'src/c.js', 'src/d.d.ts', 'packages/core/src/services/queue.ts', 'packages/core/src/services/pause/index.ts', 'apps/web/src/components/button.tsx'];

  it('resolves a relative specifier written with the output extension to its source, and adds a missing extension or index', () => {
    expect(resolve('src/main.ts', 'typescript', ['./a.js', './b', './util', './c.js', './d'], files)).toMatchObject({ resolved: ['src/a.ts', 'src/b.tsx', 'src/util/index.ts', 'src/c.js', 'src/d.d.ts'], kinds: ['relative'], external: [] });
    expect(resolve('src/util/x.ts', 'typescript', ['../a.js'], files).resolved).toEqual(['src/a.ts']);
  });

  it('leaves libraries and node modules external', () => {
    expect(resolve('src/main.ts', 'typescript', ['react', 'node:fs', 'lodash/fp', './missing.js', '../../outside'], files)).toMatchObject({ resolved: [], external: ['react', 'node:fs', 'lodash/fp', './missing.js', '../../outside'] });
  });

  it('matches a workspace package or alias path by name, and only when one file is the nearest', () => {
    expect(resolve('apps/web/src/page.tsx', 'typescript', ['@flexcrew/core/services/queue.js', '@flexcrew/core/services/pause.js', '@/components/button'], files)).toMatchObject({
      resolved: ['packages/core/src/services/queue.ts', 'packages/core/src/services/pause/index.ts', 'apps/web/src/components/button.tsx'], kinds: ['inferred'], external: [],
    });
    expect(resolve('src/x.ts', 'typescript', ['@flexcrew/core'], files).external).toEqual(['@flexcrew/core']);
    expect(resolve('src/x.ts', 'typescript', ['pkg/dup'], ['a/dup.ts', 'b/dup.ts', 'src/x.ts']).external).toEqual(['pkg/dup']);
  });

  it('does not list a file as importing itself', () => {
    expect(resolve('src/a.ts', 'typescript', ['./a.js'], files).resolved).toEqual([]);
  });
});

describe('imports in other languages', () => {
  it('Python: relative, package and module imports', () => {
    const files = ['pkg/__init__.py', 'pkg/a.py', 'pkg/sub/__init__.py', 'pkg/sub/b.py', 'src/lib/util.py'];
    const result = resolve('pkg/sub/b.py', 'python', ['from .. import a', 'from ..a import thing', 'import os, pkg.a as pa', 'from lib.util import f', 'from . import sibling'], files);
    expect(result.resolved.sort()).toEqual(['pkg/__init__.py', 'pkg/a.py', 'pkg/sub/__init__.py', 'src/lib/util.py']);
    expect(result.external).toEqual(['os']);
    // A name imported from a package may be a module of it.
    expect(resolve('pkg/a.py', 'python', ['from . import sub', 'from .sub import b'], files).resolved.sort()).toEqual(['pkg/__init__.py', 'pkg/sub/__init__.py', 'pkg/sub/b.py']);
    expect(resolve('pkg/a.py', 'python', ['from .missing import x'], files).external).toEqual(['.missing']);
  });

  it('Go: a package is all of its files, matched by the end of the import path', () => {
    const files = ['cmd/main.go', 'internal/billing/invoice.go', 'internal/billing/invoice_test.go', 'internal/billing/tax.go', 'pkg/util/util.go'];
    expect(resolve('cmd/main.go', 'go', ['import (\n\t"fmt"\n\t"example.com/app/internal/billing"\n\t"github.com/x/util"\n)'], files)).toMatchObject({
      resolved: ['internal/billing/invoice.go', 'internal/billing/tax.go'], external: ['fmt', 'github.com/x/util'],
    });
  });

  it('Java, Kotlin and Scala: a class by its package, a package by a wildcard', () => {
    const files = ['src/main/java/app/billing/Invoice.java', 'src/main/java/app/billing/Tax.java', 'src/main/kotlin/app/util/Strings.kt', 'src/main/scala/app/model/User.scala'];
    expect(resolve('src/main/java/app/Main.java', 'java', ['import app.billing.Invoice;', 'import static app.billing.Tax.rate;', 'import java.util.List;', 'import app.billing.*;'], files).resolved.sort()).toEqual(['src/main/java/app/billing/Invoice.java', 'src/main/java/app/billing/Tax.java']);
    expect(resolve('a/Main.kt', 'kotlin', ['import app.util.Strings', 'import app.util.Strings as S', 'import kotlin.math.max'], files)).toMatchObject({ resolved: ['src/main/kotlin/app/util/Strings.kt'], external: ['kotlin.math.max'] });
    expect(resolve('a/Main.scala', 'scala', ['import app.model.{User, Role}', 'import app.model.User._'], files).resolved).toEqual(['src/main/scala/app/model/User.scala']);
  });

  it('C and C++: beside the file first, then by the end of the path; system headers stay external', () => {
    const files = ['src/node.h', 'src/util/list.h', 'include/app/api.h', 'src/main.c'];
    expect(resolve('src/main.c', 'c', ['#include "node.h"', '#include "util/list.h"', '#include <app/api.h>', '#include <stdio.h>'], files)).toMatchObject({ resolved: ['src/node.h', 'src/util/list.h', 'include/app/api.h'], external: ['stdio.h'] });
    expect(resolve('src/main.cpp', 'cpp', ['#include <vector>'], files).external).toEqual(['vector']);
  });

  it('Ruby: relative and required files', () => {
    const files = ['lib/app/invoice.rb', 'lib/app/tax.rb', 'lib/app.rb'];
    expect(resolve('lib/app.rb', 'ruby', ["require_relative 'app/invoice'", 'require "app/tax"', "require 'json'"], files)).toMatchObject({ resolved: ['lib/app/invoice.rb', 'lib/app/tax.rb'], external: ['json'] });
  });

  it('PHP: a namespace by the end of its path, without the vendor and source folders', () => {
    const files = ['src/Models/User.php', 'src/Billing/Invoice.php'];
    expect(resolve('src/Billing/Invoice.php', 'php', ['use App\\Models\\User;', 'use Illuminate\\Support\\Str;', 'use function App\\Billing\\total;'], files)).toMatchObject({ resolved: ['src/Models/User.php'], external: ['Illuminate\\Support\\Str', 'App\\Billing\\total'] });
  });

  it('Lua: a module by its dotted name', () => {
    expect(resolve('main.lua', 'lua', ['"app.util"', "'json'"], ['app/util.lua', 'app/util/init.lua', 'main.lua'])).toMatchObject({ resolved: ['app/util.lua'], external: ['json'] });
    expect(resolve('main.lua', 'lua', ['"app.util"'], ['app/util/init.lua', 'main.lua']).resolved).toEqual(['app/util/init.lua']);
  });

  it('Rust: module declarations and crate paths', () => {
    const files = ['src/main.rs', 'src/lib.rs', 'src/billing.rs', 'src/billing/tax.rs', 'src/util/mod.rs', 'crates/x/src/lib.rs', 'crates/x/src/inner.rs'];
    expect(resolve('src/main.rs', 'rust', ['mod billing;', 'mod util;', 'mod missing;', 'use std::fmt;', 'use crate::billing::tax::Rate;'], files)).toMatchObject({
      resolved: ['src/billing.rs', 'src/util/mod.rs', 'src/billing/tax.rs'], external: ['mod missing', 'use std::fmt;'],
    });
    expect(resolve('src/billing.rs', 'rust', ['mod tax;'], files).resolved).toEqual(['src/billing/tax.rs']);
    expect(resolve('crates/x/src/lib.rs', 'rust', ['mod inner;', 'use crate::inner::Thing;'], files).resolved).toEqual(['crates/x/src/inner.rs']);
  });

  it('Dart: relative and package imports', () => {
    const files = ['lib/a.dart', 'lib/src/b.dart', 'test/a_test.dart'];
    expect(resolve('test/a_test.dart', 'dart', ["import '../lib/a.dart'", "import 'package:app/src/b.dart'", "import 'dart:async'"], files)).toMatchObject({ resolved: ['lib/a.dart', 'lib/src/b.dart'], external: ['dart:async'] });
  });

  it('Haskell: a module by its dotted name', () => {
    expect(resolve('app/Main.hs', 'haskell', ["import qualified Billing.Invoice as I", "import Data.List (foldl')"], ['src/Billing/Invoice.hs', 'app/Main.hs'])).toMatchObject({ resolved: ['src/Billing/Invoice.hs'], external: ['Data.List'] });
  });

  it('leaves what it cannot match as written, including languages it does not resolve', () => {
    expect(canResolveImports('python')).toBe(true);
    expect(canResolveImports('csharp')).toBe(false);
    expect(resolve('a.cs', 'csharp', ['using Billing.Models;'], ['Billing/Models.cs'])).toEqual({ resolved: [], kinds: [], external: ['using Billing.Models;'] });
    expect(resolve('a.py', 'python', ['x'.repeat(300)], []).external[0]).toHaveLength(120);
  });
});

describe('the import graph', () => {
  it('derives who imports whom, relative matches first', () => {
    const files = [{ path: 'src/a.ts', imports: ['./b.js', './c.js', 'react'] }, { path: 'src/b.ts', imports: ['./c.js'] }, { path: 'pkg/x.ts', imports: ['@scope/lib/src/c.js'] }, { path: 'src/c.ts', imports: [] }];
    const graph = buildImportGraph(files, files.map(file => file.path));
    expect(graph.imports('src/a.ts').resolved.map(item => item.path)).toEqual(['src/b.ts', 'src/c.ts']);
    expect(graph.imports('src/a.ts').external).toEqual(['react']);
    expect(graph.importers('src/c.ts').map(item => [item.path, item.kind])).toEqual([['src/a.ts', 'relative'], ['src/b.ts', 'relative'], ['pkg/x.ts', 'inferred']]);
    expect(graph.importers('src/a.ts')).toEqual([]);
    expect(graph.imports('unknown.ts')).toEqual({ resolved: [], external: [] });
  });
});

describe('finding where a name is used', () => {
  it('matches whole words in the same case and skips comment lines and the declaration line', () => {
    const text = ['export function load() {', '  return load2(load);', '}', '// load is called by main', 'const x = load();', 'const loaded = "load";', 'xload(); load_all(); $load(); Load();'].join('\n');
    expect(findWordLines('a.ts', text, 'load', 1).map(item => item.line)).toEqual([2, 5, 6]);
    expect(findWordLines('a.ts', text, 'load').map(item => item.line)).toEqual([1, 2, 5, 6]);
    expect(findWordLines('a.ts', 'nothing here', 'load')).toEqual([]);
    expect(findWordLines('a.ts', 'x'.repeat(300) + ' load', 'load')[0]!.text).toHaveLength(200);
  });

  it('knows each language comment style', () => {
    expect(isCommentLine('python', '  # note')).toBe(true);
    expect(isCommentLine('python', '  // not a comment')).toBe(false);
    expect(isCommentLine('typescript', ' * doc line')).toBe(true);
    expect(isCommentLine('c', '#include <a.h>')).toBe(false);
    expect(isCommentLine('lua', '-- note')).toBe(true);
    expect(isCommentLine('ruby', 'x = 1 # trailing')).toBe(false);
  });

  it('accepts only plain identifiers as names', () => {
    for (const name of ['load', '_x', '$el', 'naïve', 'a1']) expect(isPlainName(name)).toBe(true);
    for (const name of ['', '1a', 'a b', 'a.b', 'operator==', 'a-b']) expect(isPlainName(name)).toBe(false);
  });
});
