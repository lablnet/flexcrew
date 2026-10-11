import type { TreeSitterLanguage } from '../types.js';

/** Objects are reported as classes and traits as interfaces; `val`s only at file and member level. */
export const scala: TreeSitterLanguage = {
  id: 'scala',
  grammar: { package: 'tree-sitter-scala', file: 'tree-sitter-scala.wasm' },
  query: `
(import_declaration) @import

(class_definition name: (identifier) @name) @definition.class
(object_definition name: (identifier) @name) @definition.class
(trait_definition name: (identifier) @name) @definition.interface
(enum_definition name: (identifier) @name) @definition.enum
(simple_enum_case name: (identifier) @name) @definition.variable
(full_enum_case name: (identifier) @name) @definition.variable
(type_definition name: (type_identifier) @name) @definition.type

(compilation_unit (val_definition pattern: (identifier) @name) @definition.variable)
(template_body (val_definition pattern: (identifier) @name) @definition.variable)
(compilation_unit (var_definition pattern: (identifier) @name) @definition.variable)
(template_body (var_definition pattern: (identifier) @name) @definition.variable)

(function_definition name: (identifier) @name) @definition.function
(function_declaration name: (identifier) @name) @definition.function
`,
};
