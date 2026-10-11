import type { CodeSymbol } from '../types.js';

/**
 * Extraction accuracy: how many of the declarations a person marked in a source file the parser
 * found, and how much it reported that nobody marked. The marks are written by hand beside the
 * code, never produced by a parser, so a parser cannot agree with itself into a good score.
 *
 * A mark is a trailing comment on the line that holds the declaration's NAME:
 *
 *   pub fn load() {            //@ function load
 *   }                          //@end load
 *   pub const MAX: u32 = 3;    //@ variable MAX end
 *
 * `//@`, `#@` and `--@` are accepted, so every cataloged language can carry marks. Words after the
 * name: `end` (the declaration ends on this same line) and `optional` (reporting it is correct,
 * leaving it out is not a miss: fields, enum members, nested helpers). `@end a b` closes the most
 * recent open `a` and `b`. `@ a ; b` marks two declarations on one line. `@alt name` marks another line that may hold the name instead (a
 * Haskell type signature above its definition). Marks are removed before the parser sees the file;
 * line numbers do not change.
 */
export const SYMBOL_CATEGORIES = ['function', 'class', 'interface', 'enum', 'type', 'variable', 'module'] as const;
export type SymbolCategory = typeof SYMBOL_CATEGORIES[number];

export interface ExpectedSymbol {
  name: string;
  category: SymbolCategory;
  /** 1-based line of the name. */
  line: number;
  /** Other lines the name may be reported on. */
  alternativeLines: number[];
  /** 1-based last line of the declaration, when the file marks it. */
  endLine?: number;
  optional: boolean;
}

export interface AnnotatedSource {
  /** The file as the parser must see it: marks removed, every line still in place. */
  source: string;
  expected: ExpectedSymbol[];
}

const MARK = /(?:^|[ \t]+)(?:\/\/|#|--)@(end|alt)?[ \t]+(.*)$/;

/** Read the marks out of an annotated file. Throws on a malformed mark so a typo cannot hide a miss. */
export function parseAnnotatedSource(text: string): AnnotatedSource {
  const expected: ExpectedSymbol[] = [];
  const open: ExpectedSymbol[] = [];
  const alternatives: Array<{ name: string; line: number }> = [];
  const lines = text.split('\n').map((raw, index) => {
    const match = MARK.exec(raw);
    if (!match) return raw;
    const line = index + 1;
    const words = match[2]!.trim().split(/\s+/).filter(Boolean);
    if (match[1] === 'end') {
      for (const name of words) {
        const position = open.map(item => item.name).lastIndexOf(name);
        if (position < 0) throw new Error(`Line ${line}: @end ${name} closes nothing.`);
        open.splice(position, 1)[0]!.endLine = line;
      }
    } else if (match[1] === 'alt') {
      for (const name of words) alternatives.push({ name, line });
    } else {
      // Several declarations can share a line (`enum Mode { Idle, Busy }`): `@ a ; b ; c`.
      for (const mark of match[2]!.split(/\s+;\s+/)) {
        const [category, name, ...flags] = mark.trim().split(/\s+/);
        if (!name || !(SYMBOL_CATEGORIES as readonly string[]).includes(category ?? '')) throw new Error(`Line ${line}: expected "@ <category> <name>", got "${mark}".`);
        const unknown = flags.find(flag => flag !== 'end' && flag !== 'optional');
        if (unknown) throw new Error(`Line ${line}: unknown word "${unknown}" after ${name}.`);
        const symbol: ExpectedSymbol = { name, category: category as SymbolCategory, line, alternativeLines: [], optional: flags.includes('optional') };
        if (flags.includes('end')) symbol.endLine = line; else open.push(symbol);
        expected.push(symbol);
      }
    }
    return raw.slice(0, match.index);
  });
  for (const alternative of alternatives) {
    // The nearest declaration of that name is the one the extra line belongs to.
    const owner = expected.filter(item => item.name === alternative.name).sort((a, b) => Math.abs(a.line - alternative.line) - Math.abs(b.line - alternative.line))[0];
    if (!owner) throw new Error(`Line ${alternative.line}: @alt ${alternative.name} names no declaration.`);
    owner.alternativeLines.push(alternative.line);
  }
  return { source: lines.join('\n'), expected };
}

const CATEGORY_OF_KIND: Record<string, SymbolCategory> = {
  FunctionDeclaration: 'function', MethodDeclaration: 'function', GetAccessor: 'function', SetAccessor: 'function', Constructor: 'function',
  ClassDeclaration: 'class', InterfaceDeclaration: 'interface', EnumDeclaration: 'enum', TypeAliasDeclaration: 'type',
  VariableDeclaration: 'variable', PropertyDeclaration: 'variable', ModuleDeclaration: 'module',
};

/** The category a parser's kind belongs to; a kind it does not know is its own lower-cased name. */
export function categoryOfKind(kind: string): string {
  return CATEGORY_OF_KIND[kind] ?? kind.toLowerCase();
}

/**
 * The line a reported symbol's name is on. Parsers disagree about where a declaration starts
 * (a decorator, `export`, a return type on the line above), but not about where its name is.
 */
export function nameLineOf(source: string, symbol: Pick<CodeSymbol, 'name' | 'start' | 'end' | 'line'>): number {
  const span = source.slice(symbol.start, symbol.end);
  const escaped = symbol.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?<![\\p{L}\\p{N}_$])${escaped}(?![\\p{L}\\p{N}_$])`, 'u').exec(span);
  if (!match) return symbol.line;
  return symbol.line + (span.slice(0, match.index).match(/\n/g)?.length ?? 0);
}

export interface FileAccuracy {
  /** Declarations that had to be found (optional ones are not counted). */
  required: number;
  /** Required declarations the parser found. */
  found: number;
  /** Everything the parser reported. */
  reported: number;
  /** Reported symbols that are marked in the file, required or optional. */
  correct: number;
  /** Matched symbols whose kind is in the marked category. */
  kindCorrect: number;
  /** Matched symbols whose end line the file marks, and how many of those ends are right. */
  spanChecked: number;
  spanCorrect: number;
  missed: string[];
  unexpected: string[];
  wrongKind: string[];
  wrongSpan: string[];
}

/** Compare what a parser reported for one file with the file's marks. */
export function scoreFile(annotated: AnnotatedSource, symbols: readonly CodeSymbol[]): FileAccuracy {
  const result: FileAccuracy = { required: annotated.expected.filter(item => !item.optional).length, found: 0, reported: symbols.length, correct: 0, kindCorrect: 0, spanChecked: 0, spanCorrect: 0, missed: [], unexpected: [], wrongKind: [], wrongSpan: [] };
  const unmatched = new Set(annotated.expected);
  for (const symbol of symbols) {
    const line = nameLineOf(annotated.source, symbol);
    const expected = [...unmatched].find(item => item.name === symbol.name && (item.line === line || item.alternativeLines.includes(line)));
    const label = `${symbol.name}:${line}`;
    if (!expected) { result.unexpected.push(`${categoryOfKind(symbol.kind)} ${label}`); continue; }
    unmatched.delete(expected);
    result.correct++;
    if (!expected.optional) result.found++;
    if (categoryOfKind(symbol.kind) === expected.category) result.kindCorrect++;
    else result.wrongKind.push(`${label} is ${expected.category}, reported ${categoryOfKind(symbol.kind)}`);
    if (expected.endLine !== undefined) {
      result.spanChecked++;
      if (symbol.endLine === expected.endLine) result.spanCorrect++;
      else result.wrongSpan.push(`${label} ends on ${expected.endLine}, reported ${symbol.endLine}`);
    }
  }
  result.missed = [...unmatched].filter(item => !item.optional).map(item => `${item.category} ${item.name}:${item.line}`);
  return result;
}

export interface LanguageAccuracy extends FileAccuracy {
  language: string;
  /** Share of required declarations found (0 to 1). */
  recall: number;
  /** Share of reported symbols that are real declarations (0 to 1). */
  precision: number;
  /** Share of matched symbols with the right kind. */
  kindAccuracy: number;
  /** Share of checked ends that are right. */
  spanAccuracy: number;
}

const ratio = (part: number, whole: number): number => whole ? Math.round(1000 * part / whole) / 1000 : 1;

/** Add up the files of one language and work out its rates. */
export function summarizeLanguage(language: string, files: readonly FileAccuracy[]): LanguageAccuracy {
  const sum = (pick: (file: FileAccuracy) => number) => files.reduce((total, file) => total + pick(file), 0);
  const list = (pick: (file: FileAccuracy) => string[]) => files.flatMap(pick);
  const total = { required: sum(f => f.required), found: sum(f => f.found), reported: sum(f => f.reported), correct: sum(f => f.correct), kindCorrect: sum(f => f.kindCorrect), spanChecked: sum(f => f.spanChecked), spanCorrect: sum(f => f.spanCorrect) };
  return {
    language, ...total,
    missed: list(f => f.missed), unexpected: list(f => f.unexpected), wrongKind: list(f => f.wrongKind), wrongSpan: list(f => f.wrongSpan),
    recall: ratio(total.found, total.required), precision: ratio(total.correct, total.reported),
    kindAccuracy: ratio(total.kindCorrect, total.correct), spanAccuracy: ratio(total.spanCorrect, total.spanChecked),
  };
}

export const ACCURACY_METRICS = ['recall', 'precision', 'kindAccuracy', 'spanAccuracy'] as const;
export type AccuracyMetric = typeof ACCURACY_METRICS[number];
export type AccuracyBaseline = Record<string, Record<AccuracyMetric, number>>;

/** The rates to keep as the floor later changes may not go below. */
export function baselineOf(results: readonly LanguageAccuracy[]): AccuracyBaseline {
  return Object.fromEntries(results.map(result => [result.language, { recall: result.recall, precision: result.precision, kindAccuracy: result.kindAccuracy, spanAccuracy: result.spanAccuracy }]));
}

/** Every rate that fell below its baseline, and every language that has no baseline yet. */
export function accuracyRegressions(results: readonly LanguageAccuracy[], baseline: AccuracyBaseline): string[] {
  return results.flatMap(result => {
    const floor = baseline[result.language];
    if (!floor) return [`${result.language}: no baseline. Run the accuracy benchmark with --update-baseline.`];
    return ACCURACY_METRICS.filter(metric => result[metric] < floor[metric]).map(metric => `${result.language}: ${metric} fell from ${floor[metric]} to ${result[metric]}`);
  });
}

/** Rates that are now above their baseline, so the floor can be raised. */
export function accuracyImprovements(results: readonly LanguageAccuracy[], baseline: AccuracyBaseline): string[] {
  return results.flatMap(result => ACCURACY_METRICS.filter(metric => baseline[result.language] && result[metric] > baseline[result.language]![metric]).map(metric => `${result.language}: ${metric} rose from ${baseline[result.language]![metric]} to ${result[metric]}`));
}

const percent = (value: number): string => `${(100 * value).toFixed(1)}%`;

export function accuracyMarkdown(results: readonly LanguageAccuracy[]): string {
  const all = summarizeLanguage('All languages', results);
  const row = (r: LanguageAccuracy) => `| ${r.language} | ${r.found}/${r.required} | ${percent(r.recall)} | ${r.correct}/${r.reported} | ${percent(r.precision)} | ${percent(r.kindAccuracy)} | ${r.spanChecked ? percent(r.spanAccuracy) : 'n/a'} |`;
  const details = results.filter(r => r.missed.length || r.unexpected.length || r.wrongSpan.length || r.wrongKind.length).flatMap(r => [
    `### ${r.language}`, '',
    ...(r.missed.length ? [`- Missed: ${r.missed.join(', ')}`] : []),
    ...(r.unexpected.length ? [`- Not a declaration: ${r.unexpected.join(', ')}`] : []),
    ...(r.wrongSpan.length ? [`- Wrong end: ${r.wrongSpan.join('; ')}`] : []),
    ...(r.wrongKind.length ? [`- Wrong kind: ${r.wrongKind.join('; ')}`] : []), '',
  ]);
  return [
    '# Code index extraction accuracy', '',
    'Each language has a hand-marked sample file. Recall is the share of marked declarations the parser found. Precision is the share of what it reported that is marked (function-local variables are not). Kind and end are checked on the symbols that matched.', '',
    '| Language | Found | Recall | Correct of reported | Precision | Kind | End line |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...results.map(row), row(all), '',
    '## What was wrong', '', ...details,
  ].join('\n');
}
