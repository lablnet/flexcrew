import type { TreeSitterLanguage } from '../types.js';

/**
 * Kotlin writes classes, interfaces and enums with one node, so the general class pattern comes
 * first and the interface and enum patterns after it. Properties are indexed at file and class
 * level only, never inside a function.
 */
export const kotlin: TreeSitterLanguage = {
  id: 'kotlin',
  grammar: { package: '@tree-sitter-grammars/tree-sitter-kotlin', file: 'tree-sitter-kotlin.wasm' },
  query: `
(import) @import

(class_declaration name: (identifier) @name) @definition.class
(class_declaration "interface" name: (identifier) @name) @definition.interface
(class_declaration name: (identifier) @name (enum_class_body)) @definition.enum
(object_declaration name: (identifier) @name) @definition.class
(companion_object name: (identifier) @name) @definition.class
(type_alias type: (identifier) @name) @definition.type
(enum_entry (identifier) @name) @definition.variable

(source_file (property_declaration (variable_declaration (identifier) @name)) @definition.variable)
(class_body (property_declaration (variable_declaration (identifier) @name)) @definition.variable)

(function_declaration name: (identifier) @name (function_body)? @body) @definition.function
`,
};
