import type { TreeSitterLanguage } from '../types.js';

/**
 * A `struct` or `enum` is a declaration only where it has a body: `struct node *make(void)` names
 * a type, it does not declare one. Macros are indexed too: an object-like macro as a variable, a
 * function-like macro as a function. A function needs a return type, so a macro call followed by
 * a block (`FOR_EACH(x) { ... }`) is not taken for one. `.h` files are read as C.
 */
export const c: TreeSitterLanguage = {
  id: 'c',
  grammar: { package: 'tree-sitter-c', file: 'tree-sitter-c.wasm' },
  query: `
(preproc_include) @import

(preproc_def name: (identifier) @name) @definition.variable
(preproc_function_def name: (identifier) @name) @definition.function

(type_definition type: [(struct_specifier) (union_specifier)] declarator: (type_identifier) @name) @definition.class
(type_definition type: (enum_specifier) declarator: (type_identifier) @name) @definition.enum
(type_definition type: [(primitive_type) (sized_type_specifier) (type_identifier)] declarator: (type_identifier) @name) @definition.type
(type_definition declarator: [(pointer_declarator) (function_declarator) (array_declarator)] @name) @definition.type

(struct_specifier name: (type_identifier) @name body: (field_declaration_list) @body) @definition.class
(union_specifier name: (type_identifier) @name body: (field_declaration_list) @body) @definition.class
(enum_specifier name: (type_identifier) @name body: (enumerator_list) @body) @definition.enum
(enumerator name: (identifier) @name) @definition.variable
(field_declaration declarator: (field_identifier) @name) @definition.variable
(field_declaration declarator: (pointer_declarator declarator: (field_identifier) @name)) @definition.variable
(field_declaration declarator: (array_declarator declarator: (field_identifier) @name)) @definition.variable

(translation_unit (declaration declarator: (identifier) @name) @definition.variable)
(translation_unit (declaration declarator: (init_declarator declarator: (identifier) @name)) @definition.variable)
(translation_unit (declaration declarator: (init_declarator declarator: (pointer_declarator declarator: (identifier) @name))) @definition.variable)
(translation_unit (declaration declarator: (init_declarator declarator: (array_declarator declarator: (identifier) @name))) @definition.variable)
(translation_unit (declaration declarator: (pointer_declarator declarator: (identifier) @name)) @definition.variable)
(translation_unit (declaration declarator: (array_declarator declarator: (identifier) @name)) @definition.variable)

(translation_unit (declaration declarator: (function_declarator declarator: (identifier) @name)) @definition.function)
(translation_unit (declaration declarator: (pointer_declarator declarator: (function_declarator declarator: (identifier) @name))) @definition.function)
(function_definition type: (_) declarator: (function_declarator declarator: (identifier) @name) body: (compound_statement) @body) @definition.function
(function_definition type: (_) declarator: (pointer_declarator declarator: (function_declarator declarator: (identifier) @name)) body: (compound_statement) @body) @definition.function
(function_definition type: (_) declarator: (pointer_declarator declarator: (pointer_declarator declarator: (function_declarator declarator: (identifier) @name))) body: (compound_statement) @body) @definition.function
`,
};
