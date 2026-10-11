import type * as TypeScript from 'typescript';
import type { ParsedCode, CodeSymbol } from './types.js';
import { INDEX_LANGUAGES } from './languages.js';

export const CODE_EXTENSIONS = new RegExp(`\\.(?:${INDEX_LANGUAGES.flatMap(language => [...language.extensions]).join('|')})$`, 'i');

/**
 * A closure-free parser, also serialized into an isolated worker. It only traverses declarations:
 * source is parsed as data, never imported or executed. Keep all collaborators explicit.
 */
export function parseCode(ts: typeof TypeScript, filename: string, source: string): ParsedCode {
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const symbols: CodeSymbol[] = [];
  const imports: string[] = [];
  const pending: Array<{ node: TypeScript.Node; parent: string }> = [{ node: file, parent: '' }];
  while (pending.length) {
    const item = pending.pop()!;
    const node = item.node;
    let parent = item.parent;
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      imports.push(node.moduleSpecifier.text);
    }
    const declaration = ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) ||
      ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node) ||
      ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node) ||
      ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node);
    if (declaration && node.name) {
      const name = node.name.getText(file);
      const qualifiedName = parent ? parent + '.' + name : name;
      const start = node.getStart(file);
      const end = node.getEnd();
      let signatureEnd = end;
      if ('body' in node && node.body && typeof node.body === 'object' && 'getStart' in node.body) signatureEnd = (node.body as TypeScript.Node).getStart(file);
      if (ts.isVariableDeclaration(node) && node.initializer) {
        signatureEnd = node.initializer.getStart(file);
        if ((ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) signatureEnd = node.initializer.body.getStart(file);
      }
      if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isEnumDeclaration(node)) {
        const brace = source.indexOf('{', start);
        if (brace >= start && brace < end) signatureEnd = brace;
      }
      symbols.push({
        id: filename + ':' + qualifiedName + ':' + start,
        path: filename, name, qualifiedName, kind: ts.SyntaxKind[node.kind],
        signature: source.slice(start, signatureEnd).replace(/\s+/g, ' ').trim().slice(0, 400),
        start, end, line: file.getLineAndCharacterOfPosition(start).line + 1,
        endLine: file.getLineAndCharacterOfPosition(end).line + 1,
      });
      parent = qualifiedName;
    }
    // Iterative traversal avoids stack overflow on generated or deeply nested source.
    const children = node.getChildren(file);
    for (let i = children.length - 1; i >= 0; i--) pending.push({ node: children[i]!, parent });
  }
  return { symbols, imports };
}
