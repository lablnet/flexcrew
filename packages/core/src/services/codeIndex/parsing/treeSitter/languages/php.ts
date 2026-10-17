import type { TreeSitterLanguage } from '../types.js';

/** Traits are reported as interfaces; a property is named without its `$`. */
export const php: TreeSitterLanguage = {
  id: 'php',
  grammar: { package: 'tree-sitter-php', file: 'tree-sitter-php.wasm' },
  query: `
(namespace_use_declaration) @import

(namespace_definition name: (namespace_name) @name) @definition.module

(const_declaration (const_element (name) @name)) @definition.variable
(property_declaration (property_element (variable_name (name) @name))) @definition.variable
(enum_case name: (name) @name) @definition.variable

(class_declaration name: (name) @name body: (declaration_list) @body) @definition.class
(interface_declaration name: (name) @name body: (declaration_list) @body) @definition.interface
(trait_declaration name: (name) @name body: (declaration_list) @body) @definition.interface
(enum_declaration name: (name) @name) @definition.enum

(function_definition name: (name) @name body: (compound_statement) @body) @definition.function
(method_declaration name: (name) @name body: (compound_statement)? @body) @definition.function
`,
};
