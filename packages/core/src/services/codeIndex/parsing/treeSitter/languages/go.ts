import type { TreeSitterLanguage } from '../types.js';

/** Only package-level constants and variables are declarations; `:=` inside a function is not. */
export const go: TreeSitterLanguage = {
  id: 'go',
  grammar: { package: 'tree-sitter-go', file: 'tree-sitter-go.wasm' },
  query: `
(import_declaration) @import

(source_file (const_declaration (const_spec name: (identifier) @name) @definition.variable))
(source_file (var_declaration (var_spec name: (identifier) @name) @definition.variable))
(source_file (var_declaration (var_spec_list (var_spec name: (identifier) @name) @definition.variable)))
(field_declaration name: (field_identifier) @name) @definition.variable

(type_spec name: (type_identifier) @name type: (struct_type)) @definition.class
(type_spec name: (type_identifier) @name type: (interface_type)) @definition.interface
(type_spec name: (type_identifier) @name type: [(type_identifier) (qualified_type) (generic_type) (function_type) (pointer_type) (slice_type) (array_type) (map_type) (channel_type)]) @definition.type
(type_alias name: (type_identifier) @name) @definition.type

(method_elem name: (field_identifier) @name) @definition.function
(function_declaration name: (identifier) @name body: (block) @body) @definition.function
(method_declaration name: (field_identifier) @name body: (block) @body) @definition.function
`,
};
