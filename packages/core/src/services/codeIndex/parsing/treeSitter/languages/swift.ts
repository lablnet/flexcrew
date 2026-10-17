import type { TreeSitterLanguage } from '../types.js';

/**
 * Swift. One `class_declaration` node stands for a class, a struct, an actor, an enum and an
 * extension; `declaration_kind` tells them apart. An extension is reported as a class named for
 * the type it extends. Functions and properties are listed only at the top of a file and inside
 * a type, never inside a function body. An operator function (`static func == ...`) is named by its
 * operator; the grammar also tags a return type with the `name` field, so the name must be one of
 * an identifier or an operator.
 */
export const swift: TreeSitterLanguage = {
  id: 'swift',
  grammar: { package: '@flexcrew/core', file: 'tree-sitter-swift.wasm', bundled: true },
  query: `
(import_declaration) @import

(class_declaration declaration_kind: ["class" "struct" "actor" "extension"] name: (_) @name body: (_) @body) @definition.class
(class_declaration declaration_kind: "enum" name: (type_identifier) @name body: (_) @body) @definition.enum
(protocol_declaration name: (type_identifier) @name body: (_) @body) @definition.interface
(typealias_declaration name: (type_identifier) @name) @definition.type

(source_file (function_declaration name: [(simple_identifier) (custom_operator) "==" "!=" "===" "!==" "<" ">" "<=" ">=" "+" "-" "*" "/" "%" "&" "|" "^" "<<" ">>" "~" "+=" "-=" "*=" "/=" "%="] @name body: (_) @body) @definition.function)
(class_body (function_declaration name: [(simple_identifier) (custom_operator) "==" "!=" "===" "!==" "<" ">" "<=" ">=" "+" "-" "*" "/" "%" "&" "|" "^" "<<" ">>" "~" "+=" "-=" "*=" "/=" "%="] @name body: (_) @body) @definition.function)
(enum_class_body (function_declaration name: [(simple_identifier) (custom_operator) "==" "!=" "===" "!==" "<" ">" "<=" ">=" "+" "-" "*" "/" "%" "&" "|" "^" "<<" ">>" "~" "+=" "-=" "*=" "/=" "%="] @name body: (_) @body) @definition.function)
(protocol_body (protocol_function_declaration name: (simple_identifier) @name) @definition.function)
(class_body (init_declaration name: "init" @name body: (_) @body) @definition.function)
(enum_class_body (init_declaration name: "init" @name body: (_) @body) @definition.function)

(source_file (property_declaration name: (pattern (simple_identifier) @name)) @definition.variable)
(class_body (property_declaration name: (pattern (simple_identifier) @name)) @definition.variable)
(enum_class_body (property_declaration name: (pattern (simple_identifier) @name)) @definition.variable)
(protocol_body (protocol_property_declaration name: (pattern (simple_identifier) @name)) @definition.variable)
(enum_entry name: (simple_identifier) @name) @definition.variable
`,
};
