import { IdentifierCollector, isIdentifierNode } from '../identifiers.js';

/** The part of a tree-sitter cursor that reading names needs. */
export interface NameCursor {
  nodeType: string;
  nodeIsNamed: boolean;
  startIndex: number;
  endIndex: number;
  gotoFirstChild(): boolean;
  gotoNextSibling(): boolean;
  gotoParent(): boolean;
}

/**
 * Every name a syntax tree uses: its named leaf nodes that are identifiers. Walks with a cursor,
 * which allocates no node objects, so a large file costs little.
 */
export function collectIdentifiers(cursor: NameCursor, source: string): string[] {
  const names = new IdentifierCollector();
  let descending = true;
  for (;;) {
    if (descending && cursor.gotoFirstChild()) continue;
    // A leaf: take it if it is a name, then move on.
    if (descending && cursor.nodeIsNamed && isIdentifierNode(cursor.nodeType)) names.add(source.slice(cursor.startIndex, cursor.endIndex));
    if (cursor.gotoNextSibling()) { descending = true; continue; }
    if (!cursor.gotoParent()) break;
    descending = false;
  }
  return names.toArray();
}
