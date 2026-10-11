import * as fs from 'node:fs';
import * as path from 'node:path';
import { accuracyImprovements, accuracyMarkdown, accuracyRegressions, baselineOf, summarizeLanguage, type AccuracyBaseline } from '../src/services/codeIndex/benchmark/accuracy.js';
import { BASELINE_FILE, languagesWithoutCorpus, measureCorpus } from '../tests/unit/codeIndex/accuracy/measure.js';

/**
 * Extraction accuracy of the code index parsers against the hand-marked sample files.
 *
 *   --out <dir>          where results.json and results.md go
 *   --update-baseline    record the current rates as the floor (after a real improvement)
 *
 * Exits 1 when a rate fell below the baseline or a cataloged language has no sample file.
 * No model, network or SQLite is used, so the numbers are the same on every machine.
 */
const args = process.argv.slice(2);
const option = (name: string, fallback: string) => args.includes(name) ? args[args.indexOf(name) + 1] ?? fallback : fallback;
const output = path.resolve(option('--out', '../../artifacts/code-index-benchmark/accuracy'));

const results = await measureCorpus();
const uncovered = languagesWithoutCorpus();
if (args.includes('--update-baseline')) fs.writeFileSync(BASELINE_FILE, JSON.stringify(baselineOf(results), null, 2) + '\n');
const baseline = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')) as AccuracyBaseline;
const regressions = accuracyRegressions(results, baseline);
const improvements = accuracyImprovements(results, baseline);
const overall = summarizeLanguage('All languages', results);

fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ kind: 'extraction-accuracy', createdAt: new Date().toISOString(), overall, languages: results, regressions, improvements, uncovered }, null, 2));
fs.writeFileSync(path.join(output, 'results.md'), accuracyMarkdown(results));

console.table(results.concat(overall).map(r => ({ language: r.language, found: `${r.found}/${r.required}`, recall: r.recall, reported: `${r.correct}/${r.reported}`, precision: r.precision, kind: r.kindAccuracy, end: r.spanAccuracy })));
if (improvements.length) console.log(`Above the baseline (run with --update-baseline to keep):\n  ${improvements.join('\n  ')}`);
if (uncovered.length) console.error(`No sample file for: ${uncovered.join(', ')}`);
if (regressions.length) console.error(`Below the baseline:\n  ${regressions.join('\n  ')}`);
console.log(`Report: ${path.join(output, 'results.md')}`);
if (regressions.length || uncovered.length) process.exitCode = 1;
