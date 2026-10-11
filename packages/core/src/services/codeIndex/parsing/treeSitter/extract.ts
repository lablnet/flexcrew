import { KIND_OF_CATEGORY, SYMBOL_CATEGORIES, type SymbolCategory } from '../../catalog/symbolKinds.js';
import type { ParsedCode, RawSymbol } from '../../types.js';

/** The part of a syntax-tree node extraction reads. Offsets are UTF-16, rows and columns 0-based. */
export interface SyntaxNode {
  startIndex: number;
  endIndex: number;
  startPosition: { row: number; column: number };
  endPosition: { row: number; column: number };
  /** True when the node, or anything inside it, is a syntax error or a token the parser made up. */
  hasError: boolean;
  /** True for a node that stands for text the parser could not read. */
  isError: boolean;
  /** True for a token the parser made up because the source lacks it (an unclosed brace). */
  isMissing: boolean;
  children: ReadonlyArray<SyntaxNode | null>;
}

export interface QueryCapture { name: string; node: SyntaxNode }
export interface QueryMatch { patternIndex: number; captures: QueryCapture[] }

const MAX_SIGNATURE = 400;
const MAX_IMPORT = 500;

interface Found {
  node: SyntaxNode;
  /** The node the declaration really ends with, when the grammar leaves it beside the declaration instead of inside it. */
  extent?: SyntaxNode;
  name: string;
  nameStart: number;
  /** Undefined for a scope: it qualifies names but is not reported. */
  category?: SymbolCategory;
  bodyStart?: number;
  patternIndex: number;
}

function categoryOf(capture: string): SymbolCategory | undefined {
  const name = capture.startsWith('definition.') ? capture.slice('definition.'.length) : '';
  return (SYMBOL_CATEGORIES as readonly string[]).includes(name) ? name as SymbolCategory : undefined;
}

/**
 * Whether a declaration's own extent can be trusted. An error deep inside it (one statement or
 * one member the grammar cannot read) leaves its start and end where they are, so it is kept. An
 * error in its header, or a token the parser had to make up at its edges or the edges of its body
 * (an unclosed brace), means the end is a guess, and the declaration is left out.
 */
function hasTrustedExtent(node: SyntaxNode): boolean {
  if (!node.hasError) return true;
  const broken = (child: SyntaxNode | null) => !!child && (child.isError || child.isMissing);
  return !node.children.some(child => broken(child) || (!!child && child.hasError && child.children.some(inner => !!inner && inner.isMissing)));
}

/** Where a declaration begins and ends: its node, widened to its `@extent` when it has one. */
const rangeOf = (found: Found) => ({ startIndex: found.node.startIndex, endIndex: (found.extent ?? found.node).endIndex });
type Range = { startIndex: number; endIndex: number };

const contains = (outer: Range, inner: Range): boolean =>
  outer.startIndex <= inner.startIndex && outer.endIndex >= inner.endIndex && (outer.startIndex < inner.startIndex || outer.endIndex > inner.endIndex);

/** The 1-based last line of a node. A node that ends at the start of a line ends on the line before. */
function lastLine(node: SyntaxNode): number {
  const endsAtLineStart = node.endPosition.column === 0 && node.endPosition.row > node.startPosition.row;
  return node.endPosition.row + (endsAtLineStart ? 0 : 1);
}

function signatureOf(source: string, found: Found): string {
  const lineEnd = source.indexOf('\n', found.node.startIndex);
  const end = found.bodyStart ?? Math.min(found.node.endIndex, lineEnd < 0 ? found.node.endIndex : lineEnd);
  return source.slice(found.node.startIndex, end).replace(/\s+/g, ' ').trim().slice(0, MAX_SIGNATURE);
}

/**
 * Turn a language query's matches into index symbols.
 *
 * Guarantees: a declaration whose extent a syntax error makes uncertain is left out, so the index
 * never returns a partial body; a name matched by several patterns is reported once; names are qualified by
 * the declarations and scopes that contain them.
 */
export function extractSymbols(matches: readonly QueryMatch[], source: string, filename: string, language: string): ParsedCode {
  const byName = new Map<number, Found>();
  const imports = new Set<string>();
  for (const match of matches) {
    const name = match.captures.find(capture => capture.name === 'name');
    const body = match.captures.find(capture => capture.name === 'body');
    const extent = match.captures.find(capture => capture.name === 'extent');
    for (const capture of match.captures) {
      if (capture.name === 'import') {
        const text = source.slice(capture.node.startIndex, capture.node.endIndex).replace(/\s+/g, ' ').trim();
        if (text && text.length <= MAX_IMPORT) imports.add(text);
        continue;
      }
      const category = categoryOf(capture.name);
      if ((!category && capture.name !== 'scope') || !name || !hasTrustedExtent(capture.node) || (extent && !hasTrustedExtent(extent.node))) continue;
      // A name written as a symbol (Ruby's `attr_reader :total`) is stored without its colon.
      const text = source.slice(name.node.startIndex, name.node.endIndex).replace(/^:/, '');
      if (!text || /\s/.test(text)) continue;
      const found: Found = { node: capture.node, extent: extent?.node, name: text, nameStart: name.node.startIndex, category, bodyStart: body?.node.startIndex, patternIndex: match.patternIndex };
      // One name is one declaration. The wider range wins (a decorated function includes its
      // decorators); for the same range the later pattern does, so a query lists general
      // patterns first and the special cases after them.
      const earlier = byName.get(found.nameStart);
      const sameRange = earlier && rangeOf(earlier).startIndex === rangeOf(found).startIndex && rangeOf(earlier).endIndex === rangeOf(found).endIndex;
      if (!earlier || contains(rangeOf(found), rangeOf(earlier)) || (sameRange && found.patternIndex > earlier.patternIndex)) byName.set(found.nameStart, found);
    }
  }
  // Outer declarations first, so every container is known before what it contains.
  const ordered = [...byName.values()].sort((a, b) => rangeOf(a).startIndex - rangeOf(b).startIndex || rangeOf(b).endIndex - rangeOf(a).endIndex || a.nameStart - b.nameStart);
  const containers: Array<{ found: Found; qualifiedName: string }> = [];
  const symbols: RawSymbol[] = [];
  for (const found of ordered) {
    while (containers.length && !contains(rangeOf(containers[containers.length - 1]!.found), rangeOf(found))) containers.pop();
    const parent = containers[containers.length - 1];
    const qualifiedName = parent ? `${parent.qualifiedName}.${found.name}` : found.name;
    // A variable holds nothing that needs qualifying; everything else can.
    if (found.category !== 'variable') containers.push({ found, qualifiedName });
    if (!found.category) continue;
    symbols.push({
      id: `${filename}:${qualifiedName}:${found.node.startIndex}`,
      path: filename, name: found.name, qualifiedName, kind: KIND_OF_CATEGORY[found.category],
      signature: signatureOf(source, found),
      start: found.node.startIndex, end: rangeOf(found).endIndex,
      line: found.node.startPosition.row + 1, endLine: lastLine(found.extent ?? found.node),
      language, parser: 'tree-sitter',
    });
  }
  return { symbols, imports: [...imports] };
}
