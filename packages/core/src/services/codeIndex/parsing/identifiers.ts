/**
 * The identifiers a file uses, kept so a search can ask which files use a name. Only whole
 * identifiers count (never pieces of strings or comments), each name once per file, and names of
 * fewer than three characters are left out: `i`, `x` and `id` appear everywhere and finding them
 * tells nothing.
 */

export const MIN_IDENTIFIER_LENGTH = 3;
/** One generated file must not fill the index: a file keeps at most this many distinct names. */
export const MAX_IDENTIFIERS = 5_000;

const NAME = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
/**
 * The named leaf nodes of a tree-sitter grammar that hold a name: `identifier`, `type_identifier`,
 * `field_identifier`, `namespace_identifier` and so on, and the few grammars that call it
 * something else (`name` in PHP and Haskell, `variable`, `constructor`, Ruby's `constant`).
 * Keywords, literals and primitive types are other node types, so they never get in.
 */
const NAME_NODE = /(^|_)identifier$|^(name|variable|constructor|constant|module_id)$/;

export function isIdentifierNode(type: string): boolean {
  return NAME_NODE.test(type);
}

/** The distinct names a parser found. A name that is too short, too long or not an identifier is ignored. */
export class IdentifierCollector {
  private readonly names = new Set<string>();

  add(text: string): void {
    if (text.length >= MIN_IDENTIFIER_LENGTH && text.length <= 200 && this.names.size < MAX_IDENTIFIERS && NAME.test(text)) this.names.add(text);
  }

  toArray(): string[] {
    return [...this.names];
  }
}
