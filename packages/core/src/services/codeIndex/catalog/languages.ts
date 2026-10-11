/** Shared, host-independent capabilities. An extension alone never implies compiler-level analysis. */
export const INDEX_LANGUAGES = [
  { id: 'typescript', name: 'TypeScript', extensions: ['ts', 'tsx', 'mts', 'cts'], parser: 'typescript' },
  { id: 'javascript', name: 'JavaScript', extensions: ['js', 'jsx', 'mjs', 'cjs'], parser: 'typescript' },
  { id: 'python', name: 'Python', extensions: ['py', 'pyi'], parser: 'structural' },
  { id: 'php', name: 'PHP', extensions: ['php', 'phtml'], parser: 'structural' },
  { id: 'ruby', name: 'Ruby', extensions: ['rb', 'rake', 'gemspec'], parser: 'structural' },
  { id: 'swift', name: 'Swift', extensions: ['swift'], parser: 'structural' },
  { id: 'dart', name: 'Dart', extensions: ['dart'], parser: 'structural' },
  { id: 'rust', name: 'Rust', extensions: ['rs'], parser: 'structural' },
  { id: 'c', name: 'C', extensions: ['c', 'h'], parser: 'structural' },
  { id: 'cpp', name: 'C++', extensions: ['cc', 'cpp', 'cxx', 'hh', 'hpp', 'hxx'], parser: 'structural' },
  { id: 'go', name: 'Go', extensions: ['go'], parser: 'structural' },
  { id: 'haskell', name: 'Haskell', extensions: ['hs'], parser: 'structural' },
  { id: 'r', name: 'R', extensions: ['r'], parser: 'structural' },
  { id: 'java', name: 'Java', extensions: ['java'], parser: 'structural' },
  { id: 'csharp', name: 'C#', extensions: ['cs'], parser: 'structural' },
  { id: 'kotlin', name: 'Kotlin', extensions: ['kt', 'kts'], parser: 'structural' },
  { id: 'scala', name: 'Scala', extensions: ['scala', 'sc'], parser: 'structural' },
  { id: 'lua', name: 'Lua', extensions: ['lua'], parser: 'structural' },
] as const;

export type IndexLanguage = typeof INDEX_LANGUAGES[number]['id'];
export const INDEX_LANGUAGE_NAMES = INDEX_LANGUAGES.map(language => language.name).join(', ');

/** Matches every file extension the catalog lists; discovery uses it to skip other files early. */
export const CODE_EXTENSIONS = new RegExp(`\\.(?:${INDEX_LANGUAGES.flatMap(language => [...language.extensions]).join('|')})$`, 'i');

export function languageForPath(path: string): typeof INDEX_LANGUAGES[number] | undefined {
  const name = path.replace(/\\/g, '/').split('/').pop() ?? '';
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
  return INDEX_LANGUAGES.find(language => (language.extensions as readonly string[]).includes(extension));
}
