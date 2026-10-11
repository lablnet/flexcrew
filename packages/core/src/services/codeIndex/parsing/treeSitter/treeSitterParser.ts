import type * as TreeSitter from 'web-tree-sitter';
import type { ParsedCode } from '../../types.js';
import { extractSymbols } from './extract.js';
import { collectIdentifiers } from './identifiers.js';
import { engineFile, grammarFile } from './grammarFiles.js';
import { TREE_SITTER_LANGUAGES } from './languages/index.js';

interface LoadedLanguage {
  language: TreeSitter.Language;
  query: TreeSitter.Query;
}

/**
 * Parses source with tree-sitter grammars and each language's declaration query. The engine and
 * every grammar are loaded on first use and kept, so a run over many files pays for each once.
 *
 * `parse` returns undefined when the language has no grammar in this build (the package is not
 * installed, or the host shipped no file for it). The caller then uses the structural parser, so
 * a missing grammar reduces accuracy for that language and never stops indexing.
 */
export class TreeSitterParser {
  private engine?: Promise<typeof TreeSitter | undefined>;
  private readonly languages = new Map<string, Promise<LoadedLanguage | undefined>>();

  /** `grammarDirectory`: the one folder a bundling host ships the engine and grammars in. */
  constructor(private readonly grammarDirectory?: string) {}

  async parse(languageId: string, filename: string, source: string): Promise<ParsedCode | undefined> {
    const loaded = await this.load(languageId);
    const engine = await this.engine;
    if (!loaded || !engine) return undefined;
    const parser = new engine.Parser();
    try {
      parser.setLanguage(loaded.language);
      const tree = parser.parse(source);
      if (!tree) return undefined;
      try {
        const parsed = extractSymbols(loaded.query.matches(tree.rootNode), source, filename, languageId);
        const cursor = tree.walk();
        try { return { ...parsed, identifiers: collectIdentifiers(cursor, source) }; }
        finally { cursor.delete(); }
      } finally { tree.delete(); }
    } finally { parser.delete(); }
  }

  private load(languageId: string): Promise<LoadedLanguage | undefined> {
    let loading = this.languages.get(languageId);
    if (!loading) {
      loading = this.loadLanguage(languageId).catch(error => {
        this.languages.delete(languageId);
        throw error;
      });
      this.languages.set(languageId, loading);
    }
    return loading;
  }

  private async loadLanguage(languageId: string): Promise<LoadedLanguage | undefined> {
    const definition = TREE_SITTER_LANGUAGES[languageId];
    const file = definition && grammarFile(definition.grammar, this.grammarDirectory);
    if (!definition || !file) return undefined;
    const engine = await (this.engine ??= this.loadEngine().catch(error => {
      this.engine = undefined;
      throw error;
    }));
    if (!engine) return undefined;
    const language = await engine.Language.load(file);
    // A query that does not fit the grammar is our bug, not a missing grammar: fail loudly.
    return { language, query: new engine.Query(language, definition.query) };
  }

  private async loadEngine(): Promise<typeof TreeSitter | undefined> {
    let engine: typeof TreeSitter;
    try { engine = await import('web-tree-sitter'); }
    catch { return undefined; }
    const wasm = engineFile(this.grammarDirectory);
    await engine.Parser.init(wasm ? { locateFile: () => wasm } : undefined);
    return engine;
  }
}
