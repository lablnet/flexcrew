import type { TreeSitterLanguage } from '../types.js';

/**
 * A templated class or function is reported with its `template <...>` line. A method defined
 * outside its class (`Queue<T>::size`) is named by its last part. Outside a class a function needs
 * a return type, so a macro call followed by a block is not taken for one. Local declarations inside a
 * function body are not indexed, which also keeps `Queue<int> queue(limit);` from being read as
 * a function.
 */
export const cpp: TreeSitterLanguage = {
  id: 'cpp',
  grammar: { package: 'tree-sitter-cpp', file: 'tree-sitter-cpp.wasm' },
  query: `
(preproc_include) @import
(using_declaration) @import

(preproc_def name: (identifier) @name) @definition.variable
(preproc_function_def name: (identifier) @name) @definition.function

(namespace_definition name: (_) @name body: (declaration_list) @body) @definition.module

(alias_declaration name: (type_identifier) @name) @definition.type
(type_definition type: [(struct_specifier) (union_specifier) (class_specifier)] declarator: (type_identifier) @name) @definition.class
(type_definition type: (enum_specifier) declarator: (type_identifier) @name) @definition.enum
(type_definition type: [(primitive_type) (sized_type_specifier) (type_identifier) (qualified_identifier) (template_type)] declarator: (type_identifier) @name) @definition.type

(class_specifier name: (type_identifier) @name body: (field_declaration_list) @body) @definition.class
(struct_specifier name: (type_identifier) @name body: (field_declaration_list) @body) @definition.class
(union_specifier name: (type_identifier) @name body: (field_declaration_list) @body) @definition.class
(template_declaration (class_specifier name: (type_identifier) @name body: (field_declaration_list) @body)) @definition.class
(template_declaration (struct_specifier name: (type_identifier) @name body: (field_declaration_list) @body)) @definition.class
(enum_specifier name: (type_identifier) @name body: (enumerator_list) @body) @definition.enum
(enumerator name: (identifier) @name) @definition.variable

(field_declaration declarator: (field_identifier) @name) @definition.variable
(field_declaration declarator: (pointer_declarator declarator: (field_identifier) @name)) @definition.variable
(field_declaration declarator: (array_declarator declarator: (field_identifier) @name)) @definition.variable
(field_declaration declarator: (function_declarator declarator: (field_identifier) @name)) @definition.function

(translation_unit (declaration declarator: (identifier) @name) @definition.variable)
(translation_unit (declaration declarator: (init_declarator declarator: (identifier) @name)) @definition.variable)
(declaration_list (declaration declarator: (identifier) @name) @definition.variable)
(declaration_list (declaration declarator: (init_declarator declarator: (identifier) @name)) @definition.variable)

(translation_unit (declaration declarator: (function_declarator declarator: (identifier) @name)) @definition.function)
(declaration_list (declaration declarator: (function_declarator declarator: (identifier) @name)) @definition.function)
(field_declaration_list (declaration declarator: (function_declarator declarator: (identifier) @name)) @definition.function)
(linkage_specification body: (declaration declarator: (function_declarator declarator: (identifier) @name)) @definition.function)
(linkage_specification body: (declaration_list (declaration declarator: (function_declarator declarator: (identifier) @name)) @definition.function))

(function_definition type: (_) declarator: (function_declarator declarator: [(identifier) (field_identifier) (operator_name)] @name) body: (_) @body) @definition.function
(field_declaration_list (function_definition declarator: (function_declarator declarator: [(identifier) (field_identifier) (destructor_name) (operator_name)] @name) body: (_) @body) @definition.function)
(function_definition declarator: (function_declarator declarator: (qualified_identifier name: [(identifier) (destructor_name) (operator_name)] @name)) body: (_) @body) @definition.function
(function_definition declarator: (function_declarator declarator: (qualified_identifier name: (qualified_identifier name: (identifier) @name))) body: (_) @body) @definition.function
(function_definition declarator: (pointer_declarator declarator: (function_declarator declarator: [(identifier) (field_identifier)] @name)) body: (_) @body) @definition.function
(function_definition declarator: (reference_declarator (function_declarator declarator: [(identifier) (field_identifier)] @name)) body: (_) @body) @definition.function
(template_declaration (function_definition type: (_) declarator: (function_declarator declarator: [(identifier) (field_identifier)] @name) body: (_) @body)) @definition.function
(template_declaration (function_definition declarator: (function_declarator declarator: (qualified_identifier name: (identifier) @name)) body: (_) @body)) @definition.function
`,
};
