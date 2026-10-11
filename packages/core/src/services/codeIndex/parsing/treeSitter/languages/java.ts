import type { TreeSitterLanguage } from '../types.js';

/** Records and annotation types are declarations too; a method starts at its annotations. */
export const java: TreeSitterLanguage = {
  id: 'java',
  grammar: { package: 'tree-sitter-java', file: 'tree-sitter-java.wasm' },
  query: `
(import_declaration) @import

(class_declaration name: (identifier) @name body: (class_body) @body) @definition.class
(record_declaration name: (identifier) @name body: (class_body) @body) @definition.class
(interface_declaration name: (identifier) @name body: (interface_body) @body) @definition.interface
(annotation_type_declaration name: (identifier) @name) @definition.interface
(enum_declaration name: (identifier) @name body: (enum_body) @body) @definition.enum
(enum_constant name: (identifier) @name) @definition.variable

(field_declaration declarator: (variable_declarator name: (identifier) @name)) @definition.variable
(constant_declaration declarator: (variable_declarator name: (identifier) @name)) @definition.variable

(method_declaration name: (identifier) @name body: (block)? @body) @definition.function
(constructor_declaration name: (identifier) @name body: (constructor_body) @body) @definition.function
(compact_constructor_declaration name: (identifier) @name) @definition.function
`,
};
