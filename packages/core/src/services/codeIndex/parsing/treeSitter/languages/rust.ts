import type { TreeSitterLanguage } from '../types.js';

/** An `impl` block is a scope: its functions are qualified by the type, and it is not a symbol. */
export const rust: TreeSitterLanguage = {
  id: 'rust',
  grammar: { package: 'tree-sitter-rust', file: 'tree-sitter-rust.wasm' },
  query: `
(use_declaration) @import
(mod_item name: (identifier) !body) @import

(source_file (const_item name: (identifier) @name) @definition.variable)
(declaration_list (const_item name: (identifier) @name) @definition.variable)
(source_file (static_item name: (identifier) @name) @definition.variable)
(declaration_list (static_item name: (identifier) @name) @definition.variable)
(struct_item body: (field_declaration_list (field_declaration name: (field_identifier) @name) @definition.variable))
(enum_variant name: (identifier) @name) @definition.variable

(type_item name: (type_identifier) @name) @definition.type
(associated_type name: (type_identifier) @name) @definition.type
(struct_item name: (type_identifier) @name) @definition.class
(union_item name: (type_identifier) @name) @definition.class
(enum_item name: (type_identifier) @name) @definition.enum
(trait_item name: (type_identifier) @name body: (declaration_list) @body) @definition.interface
(mod_item name: (identifier) @name) @definition.module

(impl_item type: (type_identifier) @name) @scope
(impl_item type: (generic_type type: (type_identifier) @name)) @scope

(macro_definition name: (identifier) @name) @definition.function
(function_item name: (identifier) @name body: (block) @body) @definition.function
(function_signature_item name: (identifier) @name) @definition.function
`,
};
