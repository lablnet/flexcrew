import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAnnotatedSource, scoreFile, summarizeLanguage, type FileAccuracy, type LanguageAccuracy } from '../../../../src/services/codeIndex/benchmark/accuracy.js';
import { INDEX_LANGUAGES, languageForPath } from '../../../../src/services/codeIndex/catalog/languages.js';
import { createSourceParser } from '../../../../src/services/codeIndex/parsing/parseWorker.js';

export const CORPUS_DIRECTORY = fileURLToPath(new URL('./corpus/', import.meta.url));
export const BASELINE_FILE = fileURLToPath(new URL('./baseline.json', import.meta.url));

/** Languages in the catalog that have no marked sample file yet. */
export function languagesWithoutCorpus(): string[] {
  const covered = new Set(readdirSync(CORPUS_DIRECTORY).map(file => languageForPath(file)?.id));
  return INDEX_LANGUAGES.map(language => language.id).filter(id => !covered.has(id));
}

/**
 * Run the real parsers over every marked sample file and score each language, in catalog order.
 * The parsers are called directly: the worker thread adds nothing to what they extract.
 */
export async function measureCorpus(): Promise<LanguageAccuracy[]> {
  const parse = createSourceParser();
  const byLanguage = new Map<string, FileAccuracy[]>();
  for (const file of readdirSync(CORPUS_DIRECTORY).sort()) {
    const language = languageForPath(file);
    if (!language) throw new Error(`${file} is not a cataloged language.`);
    const annotated = parseAnnotatedSource(readFileSync(join(CORPUS_DIRECTORY, file), 'utf8'));
    const parsed = await parse({ path: file, source: annotated.source, language: language.id, parser: language.parser });
    byLanguage.set(language.id, [...(byLanguage.get(language.id) ?? []), scoreFile(annotated, parsed.symbols)]);
  }
  return INDEX_LANGUAGES.filter(language => byLanguage.has(language.id)).map(language => summarizeLanguage(language.name, byLanguage.get(language.id)!));
}
