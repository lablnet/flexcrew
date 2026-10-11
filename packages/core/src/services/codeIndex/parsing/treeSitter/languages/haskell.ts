import type { TreeSitterLanguage } from '../types.js';

/**
 * Top-level bindings are functions, whether or not they take arguments. A type signature is not a
 * declaration of its own: the binding below it is. `data`, `newtype` and `type` are types.
 */
export const haskell: TreeSitterLanguage = {
  id: 'haskell',
  grammar: { package: 'tree-sitter-haskell', file: 'tree-sitter-haskell.wasm' },
  query: `
(import) @import

(header module: (module) @name) @definition.module

(data_type name: (name) @name) @definition.type
(newtype name: (name) @name) @definition.type
(type_synomym name: (name) @name) @definition.type
(class name: (name) @name) @definition.class

(declarations (function name: (variable) @name) @definition.function)
(declarations (bind name: (variable) @name) @definition.function)
(class_declarations (signature name: (variable) @name) @definition.function)
(instance_declarations (function name: (variable) @name) @definition.function)
`,
};
