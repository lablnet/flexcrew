/**
 * Measures the code index on generated projects of growing size, on the real SQLite store.
 *
 *   node scripts/run-code-index-benchmark.mjs --script scale --sizes 1000,10000 --out ../../artifacts/code-index-benchmark/scale
 *
 * Gates (exit code 1) count work, never time: a refresh with no change must parse and read nothing,
 * one edited file must cost one parse, reopening must cost none, and retrieval and imports must be
 * as accurate as the project was built to be. Times and memory are written to the report.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileBytes, runScale } from '../src/services/codeIndex/benchmark/scaleRun.js';
import { scaleFailures, scaleMarkdown, type ScaleResult } from '../src/services/codeIndex/benchmark/scaleReport.js';
import { SqliteCodeIndexStore } from '../src/services/codeIndex/store/sqliteStore.js';

const argument = (name: string): string | undefined => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
const sizes = (argument('--sizes') ?? '1000,5000').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
const out = argument('--out');
if (!sizes.length) throw new Error('--sizes needs a comma-separated list of file counts.');

const results: ScaleResult[] = [];
const failures: string[] = [];
for (const files of sizes) {
  console.log(`${files} files`);
  const directory = mkdtempSync(join(tmpdir(), 'flexcrew-scale-db-'));
  const database = join(directory, 'index.sqlite');
  try {
    const result = await runScale({
      files, log: console.log,
      openStore: () => new SqliteCodeIndexStore(database),
      diskBytes: () => fileBytes(database, database + '-wal', database + '-shm'),
    });
    results.push(result);
    for (const failure of scaleFailures(result)) failures.push(`${files} files: ${failure}`);
  } finally { rmSync(directory, { recursive: true, force: true }); }
}
const markdown = scaleMarkdown(results, 'SQLite');
console.log('\n' + markdown);
if (out) {
  mkdirSync(resolve(out), { recursive: true });
  writeFileSync(join(resolve(out), 'scale.md'), markdown + '\n');
  writeFileSync(join(resolve(out), 'scale.json'), JSON.stringify(results, null, 2));
}
if (failures.length) { console.error('\nScale gates failed:\n' + failures.map(f => '  - ' + f).join('\n')); process.exitCode = 1; }
