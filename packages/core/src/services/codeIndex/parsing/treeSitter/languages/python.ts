import type { TreeSitterLanguage } from '../types.js';

/** A decorated definition is reported with its decorators; module and class assignments are variables. */
export const python: TreeSitterLanguage = {
  id: 'python',
  grammar: { package: 'tree-sitter-python', file: 'tree-sitter-python.wasm' },
  query: `
(import_statement) @import
(import_from_statement) @import

(module (expression_statement (assignment left: (identifier) @name) @definition.variable))
(class_definition body: (block (expression_statement (assignment left: (identifier) @name) @definition.variable)))

(function_definition name: (identifier) @name body: (block) @body) @definition.function
(decorated_definition definition: (function_definition name: (identifier) @name body: (block) @body)) @definition.function
(class_definition name: (identifier) @name body: (block) @body) @definition.class
(decorated_definition definition: (class_definition name: (identifier) @name body: (block) @body)) @definition.class
`,
};
