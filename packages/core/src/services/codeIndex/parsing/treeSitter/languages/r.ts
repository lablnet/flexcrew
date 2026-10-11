import type { TreeSitterLanguage } from '../types.js';

/**
 * R has no declarations beyond assignments. A name assigned at the top of a file is a variable, one
 * assigned a function is a function, and one assigned the result of `setRefClass`, `setClass` or
 * `R6Class` is a class. Calls to `library` and `require` are the imports.
 */
export const r: TreeSitterLanguage = {
  id: 'r',
  grammar: { package: '@davisvaughan/tree-sitter-r', file: 'tree-sitter-r.wasm' },
  query: `
(program (call function: (identifier) @_load) @import (#match? @_load "^(library|require|requireNamespace|loadNamespace)$"))

(program (binary_operator lhs: (identifier) @name operator: ["<-" "=" "<<-"] rhs: (_)) @definition.variable)
(program (binary_operator lhs: (identifier) @name operator: ["<-" "=" "<<-"] rhs: (function_definition)) @definition.function)
(program (binary_operator lhs: (identifier) @name operator: ["<-" "=" "<<-"] rhs: (call function: (identifier) @_class)) @definition.class (#match? @_class "^(setRefClass|setClass|R6Class)$"))
`,
};
