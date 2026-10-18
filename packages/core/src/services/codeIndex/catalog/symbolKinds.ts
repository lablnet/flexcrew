/**
 * The seven things a search can ask for. Every parser reports a `kind` in its own words (the
 * TypeScript compiler's node names, or the names tree-sitter queries are mapped to); the index
 * groups them into these categories so a filter means the same in every language.
 */
export const SYMBOL_CATEGORIES = ['function', 'class', 'interface', 'enum', 'type', 'variable', 'module'] as const;
export type SymbolCategory = typeof SYMBOL_CATEGORIES[number];

/** The kind a tree-sitter capture of each category is stored as. */
export const KIND_OF_CATEGORY: Record<SymbolCategory, string> = {
  function: 'FunctionDeclaration',
  class: 'ClassDeclaration',
  interface: 'InterfaceDeclaration',
  enum: 'EnumDeclaration',
  type: 'TypeAliasDeclaration',
  variable: 'VariableDeclaration',
  module: 'ModuleDeclaration',
};

const CATEGORY_OF_KIND: Readonly<Record<string, SymbolCategory>> = {
  FunctionDeclaration: 'function', MethodDeclaration: 'function', GetAccessor: 'function', SetAccessor: 'function', Constructor: 'function', PropertyAssignment: 'function',
  ClassDeclaration: 'class', InterfaceDeclaration: 'interface', EnumDeclaration: 'enum', TypeAliasDeclaration: 'type',
  VariableDeclaration: 'variable', PropertyDeclaration: 'variable', ModuleDeclaration: 'module',
};

/** The category a parser's kind belongs to; a kind nobody knows is its own lower-cased name. */
export function categoryOfKind(kind: string): string {
  return CATEGORY_OF_KIND[kind] ?? kind.toLowerCase();
}

/** The category to store a symbol under: an unknown kind is treated as a variable, the least specific. */
export function symbolCategory(kind: string): SymbolCategory {
  return CATEGORY_OF_KIND[kind] ?? 'variable';
}
