import type { TreeSitterLanguage } from '../types.js';

/**
 * Lua has no declarations beyond functions and assignments. File-level assignments are variables,
 * and one whose value is a function is a function: `M.double = function(value) ... end`.
 */
export const lua: TreeSitterLanguage = {
  id: 'lua',
  grammar: { package: '@tree-sitter-grammars/tree-sitter-lua', file: 'tree-sitter-lua.wasm' },
  query: `
((function_call name: (identifier) @_function arguments: (arguments (string) @import)) (#eq? @_function "require"))

(chunk (variable_declaration (assignment_statement (variable_list name: (identifier) @name))) @definition.variable)
(chunk (assignment_statement (variable_list name: (identifier) @name)) @definition.variable)
(chunk (variable_declaration (assignment_statement (variable_list name: (identifier) @name) (expression_list value: (function_definition)))) @definition.function)
(chunk (assignment_statement (variable_list name: (identifier) @name) (expression_list value: (function_definition))) @definition.function)
(assignment_statement (variable_list name: (dot_index_expression field: (identifier) @name)) (expression_list value: (function_definition))) @definition.function

(function_declaration name: (identifier) @name) @definition.function
(function_declaration name: (dot_index_expression field: (identifier) @name)) @definition.function
(function_declaration name: (method_index_expression method: (identifier) @name)) @definition.function
`,
};
