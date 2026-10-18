import type { TreeSitterLanguage } from '../types.js';

/**
 * Dart. This grammar keeps a function's body beside its signature instead of inside it, so every
 * function pattern ends with `. (function_body) @extent`: the declaration runs to the end of the
 * body. Top-level variables sit flat in the file (`const`, the type and the name are siblings), so
 * a variable's range is its `name = value` part. A mixin and an extension are reported as classes, as the other languages' equivalents are.
 */
export const dart: TreeSitterLanguage = {
  id: 'dart',
  grammar: { package: '@flexcrew/core', file: 'tree-sitter-dart.wasm', bundled: true },
  query: `
(import_specification) @import

(class_definition name: (identifier) @name body: (class_body) @body) @definition.class
(mixin_declaration (identifier) @name (class_body) @body) @definition.class
(extension_declaration name: (identifier) @name (extension_body) @body) @definition.class
(enum_declaration name: (identifier) @name body: (enum_body) @body) @definition.enum
(type_alias . "typedef" . (type_identifier) @name) @definition.type

(program (static_final_declaration_list (static_final_declaration (identifier) @name) @definition.variable))
(program (initialized_identifier_list (initialized_identifier (identifier) @name) @definition.variable))

(program (function_signature (identifier) @name) @definition.function . (function_body) @extent)

; Members. A method's signature and body are siblings; the parent is whatever holds members (class, mixin, enum, extension).
(_ (method_signature (function_signature (identifier) @name)) @definition.function . (function_body) @extent)
(_ (method_signature (getter_signature (identifier) @name)) @definition.function . (function_body) @extent)
(_ (method_signature (setter_signature (identifier) @name)) @definition.function . (function_body) @extent)
(_ (method_signature (operator_signature) @name) @definition.function . (function_body) @extent)
(_ (method_signature (factory_constructor_signature . (identifier) . (identifier)? @name)) @definition.function . (function_body) @extent)
(_ (method_signature (constructor_signature . (identifier) @name . (formal_parameter_list))) @definition.function . (function_body) @extent)
(_ (method_signature (constructor_signature (identifier) . (identifier) @name . (formal_parameter_list))) @definition.function . (function_body) @extent)

; Members without a body: abstract, external and bodiless constructors.
(_ (declaration (getter_signature (identifier) @name)) @definition.function)
(_ (declaration (function_signature (identifier) @name)) @definition.function)
(_ (declaration (constructor_signature . (identifier) @name . (formal_parameter_list))) @definition.function)
(_ (declaration (constructor_signature (identifier) . (identifier) @name . (formal_parameter_list))) @definition.function)
(_ (declaration (constant_constructor_signature (const_builtin) . (identifier) @name . (formal_parameter_list))) @definition.function)
(_ (declaration (constant_constructor_signature (identifier) . (identifier) @name . (formal_parameter_list))) @definition.function)
`,
};
