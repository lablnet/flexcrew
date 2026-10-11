/**
 * Shared, host-independent capabilities. An extension alone never implies compiler-level analysis.
 * `parser` is how a language is read: `typescript` (the compiler's syntax tree), `tree-sitter`
 * (the language's own grammar; falls back to `structural` when a build has no grammar file) or
 * `structural` (our tokenizer and declaration rules, for languages without a usable grammar).
 */
export const INDEX_LANGUAGES = [
  { id: 'typescript', name: 'TypeScript', extensions: ['ts', 'tsx', 'mts', 'cts'], parser: 'typescript' },
  { id: 'javascript', name: 'JavaScript', extensions: ['js', 'jsx', 'mjs', 'cjs'], parser: 'typescript' },
  { id: 'python', name: 'Python', extensions: ['py', 'pyi'], parser: 'tree-sitter' },
  { id: 'php', name: 'PHP', extensions: ['php', 'phtml'], parser: 'tree-sitter' },
  { id: 'ruby', name: 'Ruby', extensions: ['rb', 'rake', 'gemspec'], parser: 'tree-sitter' },
  { id: 'swift', name: 'Swift', extensions: ['swift'], parser: 'structural' },
  { id: 'dart', name: 'Dart', extensions: ['dart'], parser: 'structural' },
  { id: 'rust', name: 'Rust', extensions: ['rs'], parser: 'tree-sitter' },
  { id: 'c', name: 'C', extensions: ['c', 'h'], parser: 'tree-sitter' },
  { id: 'cpp', name: 'C++', extensions: ['cc', 'cpp', 'cxx', 'hh', 'hpp', 'hxx'], parser: 'tree-sitter' },
  { id: 'go', name: 'Go', extensions: ['go'], parser: 'tree-sitter' },
  { id: 'haskell', name: 'Haskell', extensions: ['hs'], parser: 'tree-sitter' },
  { id: 'r', name: 'R', extensions: ['r'], parser: 'structural' },
  { id: 'java', name: 'Java', extensions: ['java'], parser: 'tree-sitter' },
  { id: 'csharp', name: 'C#', extensions: ['cs'], parser: 'tree-sitter' },
  { id: 'kotlin', name: 'Kotlin', extensions: ['kt', 'kts'], parser: 'tree-sitter' },
  { id: 'scala', name: 'Scala', extensions: ['scala', 'sc'], parser: 'tree-sitter' },
  { id: 'lua', name: 'Lua', extensions: ['lua'], parser: 'tree-sitter' },
] as const;

export type IndexLanguage = typeof INDEX_LANGUAGES[number]['id'];
export type IndexParser = typeof INDEX_LANGUAGES[number]['parser'];
export const INDEX_LANGUAGE_NAMES = INDEX_LANGUAGES.map(language => language.name).join(', ');
export const STRUCTURAL_LANGUAGE_NAMES = (() => {
  const names = INDEX_LANGUAGES.filter(language => language.parser === 'structural').map(language => language.name);
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
})();

/** Matches every file extension the catalog lists; discovery uses it to skip other files early. */
export const CODE_EXTENSIONS = new RegExp(`\\.(?:${INDEX_LANGUAGES.flatMap(language => [...language.extensions]).join('|')})$`, 'i');

export function languageForPath(path: string): typeof INDEX_LANGUAGES[number] | undefined {
  const name = path.replace(/\\/g, '/').split('/').pop() ?? '';
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
  return INDEX_LANGUAGES.find(language => (language.extensions as readonly string[]).includes(extension));
}
