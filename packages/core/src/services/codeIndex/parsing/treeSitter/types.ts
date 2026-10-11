/** The npm package a grammar comes from and the prebuilt WebAssembly file inside it. */
export interface GrammarSource {
  package: string;
  file: string;
}

/**
 * One language parsed with tree-sitter. `query` says which syntax-tree nodes are declarations.
 * Captures it may use:
 *
 *   @definition.function | .class | .interface | .enum | .type | .variable | .module
 *                 the whole declaration; its range is what the index returns as source
 *   @scope        a block that only qualifies the names inside it and is not a symbol itself
 *                 (a Rust `impl`, a Swift `extension`)
 *   @name         the declaration's (or scope's) name; required in every pattern
 *   @body         where the body starts; the signature is the text before it
 *   @import       an import, kept as text
 *
 * When several patterns capture the same name, the widest declaration wins, and for the same
 * range the pattern written later does: put general patterns first and special cases after.
 *
 * A query lists top-level and member declarations only. Variables inside a function body are
 * never matched: they are noise in an index of where things are defined.
 */
export interface TreeSitterLanguage {
  /** The id of the language in the catalog. */
  id: string;
  grammar: GrammarSource;
  query: string;
}
