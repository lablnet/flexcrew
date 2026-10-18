import type { TreeSitterLanguage } from '../types.js';

/**
 * Constants are variables wherever they are assigned. `attr_reader :name` declares `name`.
 * An endless method (`def paid? = @paid`) is a method like any other.
 */
export const ruby: TreeSitterLanguage = {
  id: 'ruby',
  grammar: { package: 'tree-sitter-ruby', file: 'tree-sitter-ruby.wasm' },
  query: `
((call method: (identifier) @_method) @import (#match? @_method "^(require|require_relative|load)$"))

(module name: (_) @name) @definition.module
(class name: (_) @name) @definition.class

(assignment left: (constant) @name) @definition.variable
((call method: (identifier) @_method arguments: (argument_list (simple_symbol) @name)) @definition.variable (#match? @_method "^attr_(reader|writer|accessor)$"))

(method name: (_) @name) @definition.function
(singleton_method name: (_) @name) @definition.function
`,
};
