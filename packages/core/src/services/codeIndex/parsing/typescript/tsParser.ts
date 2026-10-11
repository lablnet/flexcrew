import type * as TypeScript from 'typescript';
import type { ParsedCode, RawSymbol } from '../../types.js';
import { IdentifierCollector } from '../identifiers.js';

/**
 * TypeScript and JavaScript declarations from the compiler's syntax tree. It only traverses
 * declarations: source is parsed as data, never imported or executed. The compiler is passed in so
 * the worker can load it on first use and tests can call this directly.
 *
 * Reported: functions, methods, constructors, accessors, classes, interfaces, enums, type
 * aliases, namespaces, variables and class properties, and object-literal properties holding a
 * function. A variable is reported only at the top of a file or a namespace: one declared inside a
 * function, a block or a loop is not somewhere another file can point to, and a search for a name
 * should not find every local called `result`. A function stored in an object literal is reported
 * only when the object is not inside a function either.
 */
export function parseCode(ts: typeof TypeScript, filename: string, source: string): ParsedCode {
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const symbols: RawSymbol[] = [];
  const imports: string[] = [];
  const identifiers = new IdentifierCollector();
  const pending: Array<{ node: TypeScript.Node; parent: string; insideFunction: boolean }> = [{ node: file, parent: '', insideFunction: false }];
  const isFunctionLike = (node: TypeScript.Node) =>
    ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node);
  /** A variable at the top of a file or a namespace, as opposed to one in a function, a block or a loop header. */
  const isTopLevelVariable = (node: TypeScript.VariableDeclaration) => {
    const statement = node.parent?.parent;
    return !!statement && ts.isVariableStatement(statement) && (ts.isSourceFile(statement.parent) || ts.isModuleBlock(statement.parent));
  };
  /** The name a declaration is reported under, or undefined when it is not one. */
  const nameOf = (node: TypeScript.Node, insideFunction: boolean): string | undefined => {
    if (ts.isConstructorDeclaration(node)) return 'constructor';
    // `export default function () {}` and `export default class {}` have no name of their own.
    if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && !node.name) return ts.getModifiers(node)?.some(modifier => modifier.kind === ts.SyntaxKind.DefaultKeyword) ? 'default' : undefined;
    if (ts.isPropertyAssignment(node)) return !insideFunction && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) ? node.name.getText(file) : undefined;
    const declaration = ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) ||
      ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node) ||
      ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node) ||
      ts.isModuleDeclaration(node) || ts.isPropertyDeclaration(node) || (ts.isVariableDeclaration(node) && isTopLevelVariable(node));
    return declaration && node.name ? node.name.getText(file) : undefined;
  };
  while (pending.length) {
    const item = pending.pop()!;
    const node = item.node;
    let parent = item.parent;
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      imports.push(node.moduleSpecifier.text);
    }
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) identifiers.add(node.text);
    // `require('x')` and `import('x')` import too, wherever they appear.
    if (ts.isCallExpression(node) && node.arguments.length && ts.isStringLiteralLike(node.arguments[0]!)
      && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) imports.push(node.arguments[0].text);
    const name = nameOf(node, item.insideFunction);
    if (name !== undefined) {
      const qualifiedName = parent ? parent + '.' + name : name;
      const start = node.getStart(file);
      const end = node.getEnd();
      let signatureEnd = end;
      if ('body' in node && node.body && typeof node.body === 'object' && 'getStart' in node.body) signatureEnd = (node.body as TypeScript.Node).getStart(file);
      const initializer = ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node) ? node.initializer : undefined;
      const holdsFunction = !!initializer && (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer));
      if (initializer) {
        signatureEnd = initializer.getStart(file);
        if (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer)) signatureEnd = initializer.body.getStart(file);
      }
      if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isEnumDeclaration(node) || ts.isModuleDeclaration(node)) {
        const brace = source.indexOf('{', start);
        if (brace >= start && brace < end) signatureEnd = brace;
      }
      symbols.push({
        id: filename + ':' + qualifiedName + ':' + start,
        path: filename, name, qualifiedName,
        // A constant or property that holds a function is one: that is what a search for it wants.
        kind: holdsFunction ? (ts.isVariableDeclaration(node) ? 'FunctionDeclaration' : 'MethodDeclaration') : ts.SyntaxKind[node.kind],
        signature: source.slice(start, signatureEnd).replace(/\s+/g, ' ').trim().slice(0, 400),
        start, end, line: file.getLineAndCharacterOfPosition(start).line + 1,
        endLine: file.getLineAndCharacterOfPosition(end).line + 1,
      });
      parent = qualifiedName;
    }
    // Iterative traversal avoids stack overflow on generated or deeply nested source.
    const insideFunction = item.insideFunction || isFunctionLike(node);
    const children = node.getChildren(file);
    for (let i = children.length - 1; i >= 0; i--) pending.push({ node: children[i]!, parent, insideFunction });
  }
  return { symbols, imports, identifiers: identifiers.toArray() };
}
