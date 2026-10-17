import type { ParsedCode, RawSymbol } from '../../types.js';
import { IdentifierCollector } from '../identifiers.js';
import { tokenizeSource, type SourceToken } from './lexer.js';

/**
 * Balanced-token / indentation declaration extraction. It deliberately skips uncertain forms;
 * macros, metaprogramming, operator declarations and compiler-resolved references need ordinary
 * search or a future full grammar adapter. No project interpreter is invoked.
 */
export function parseStructuralCode(language: string, filename: string, source: string): ParsedCode {
  const tokens = tokenizeSource(language, source);
  const symbols: RawSymbol[] = [];
  const imports: string[] = [];
  const pairs = new Map<number, number>();
  const stack: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const text = tokens[i]!.text;
    if (tokens[i]!.literal) continue;
    if (['(', '[', '{'].includes(text)) stack.push(i);
    else if ([')', ']', '}'].includes(text)) {
      const open = stack[stack.length - 1];
      if (open !== undefined && ({ ')': '(', ']': '[', '}': '{' }[text]) === tokens[open]!.text) { pairs.set(open, i); stack.pop(); }
    }
  }
  const occupied = new Set<number>();
  function identifier(token: SourceToken | undefined): boolean {
    return !!token && !token.literal && /^[\p{L}_$][\p{L}\p{N}_$]*[!?]?$/u.test(token.text);
  }
  function emit(nameIndex: number, startIndex: number, endIndex: number, kind: string, signatureEnd?: number): void {
    const name = tokens[nameIndex]; const first = tokens[startIndex]; const last = tokens[endIndex];
    if (!name || !first || !last || occupied.has(name.start) || !identifier(name)) return;
    occupied.add(name.start);
    let parent: RawSymbol | undefined;
    for (const symbol of symbols) if (symbol.start < first.start && symbol.end >= last.end && (!parent || symbol.start > parent.start)) parent = symbol;
    const qualifiedName = parent ? parent.qualifiedName + '.' + name.text : name.text;
    symbols.push({ id: filename + ':' + qualifiedName + ':' + first.start, path: filename, name: name.text, qualifiedName, kind, start: first.start, end: last.end, line: first.line, endLine: last.line, signature: source.slice(first.start, signatureEnd ?? last.end).replace(/\s+/g, ' ').trim().slice(0, 400), language, parser: 'structural' });
  }
  function lineStart(index: number): number {
    while (index > 0 && tokens[index - 1]!.line === tokens[index]!.line && !['{', '}', ';'].includes(tokens[index - 1]!.text)) index--;
    return index;
  }
  function indentedEnd(index: number): number {
    const column = tokens[lineStart(index)]!.column;
    let end = tokens.length - 1;
    for (let j = index + 1; j < tokens.length; j++) {
      if (tokens[j]!.line > tokens[index]!.line && tokens[j]!.column <= column && (j === 0 || tokens[j - 1]!.line < tokens[j]!.line)) { end = j - 1; break; }
      // A closing parenthesis may align with `def` while still belonging to its multiline header.
      if (pairs.has(j)) j = pairs.get(j)!;
    }
    return end;
  }
  function keywordEnd(index: number): number | undefined {
    let depth = 1;
    for (let j = index + 1; j < tokens.length; j++) {
      const token = tokens[j]!; if (token.literal) continue;
      if (language === 'ruby' && (['.', '::'].includes(tokens[j - 1]?.text ?? '') || tokens[j + 1]?.text === ':')) continue;
      const openers = language === 'lua' ? ['function', 'if', 'for', 'while', 'do', 'repeat'] : ['def', 'class', 'module', 'if', 'unless', 'case', 'begin', 'while', 'until', 'for', 'do'];
      if (openers.includes(token.text)) {
        // Ruby postfix conditions do not open blocks. A same-line loop's `do` is redundant.
        if (language === 'ruby' && ['if', 'unless', 'while', 'until'].includes(token.text) && j > 0 && tokens[j - 1]!.line === token.line && tokens[j - 1]!.text !== ';') continue;
        if (token.text === 'do' && tokens.slice(lineStart(j), j).some(item => ['while', 'for', 'until'].includes(item.text))) continue;
        depth++;
      }
      if (token.text === 'end' || (language === 'lua' && token.text === 'until')) { if (--depth === 0) return j; }
    }
    return undefined;
  }
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!; if (token.literal) continue;
    const word = token.text;
    if (['import', 'from', 'use', 'require', 'require_relative', 'include', 'library', 'using', 'package'].includes(word)) {
      let end = i + 1; while (end < tokens.length && tokens[end]!.line === token.line && tokens[end]!.text !== ';') end++;
      const value = source.slice(token.start, tokens[Math.max(i, end - 1)]!.end).trim();
      if (value.length <= 500) imports.push(value);
    }
    if (language === 'python' && ['def', 'class'].includes(word) && identifier(tokens[i + 1])) {
      const start = i > 0 && tokens[i - 1]!.text === 'async' ? i - 1 : i;
      let colon = i + 2;
      while (colon < tokens.length && tokens[colon]!.text !== ':') { if (pairs.has(colon)) colon = pairs.get(colon)!; colon++; }
      if (colon < tokens.length) emit(i + 1, start, indentedEnd(start), word === 'class' ? 'ClassDeclaration' : 'FunctionDeclaration', tokens[colon]!.start);
      continue;
    }
    if (language === 'ruby' && ['def', 'class', 'module'].includes(word)) {
      let name = i + 1; if (tokens[name]?.text === 'self' && tokens[name + 1]?.text === '.') name += 2;
      const end = keywordEnd(i);
      if (end !== undefined) emit(name, i, end, word === 'def' ? 'FunctionDeclaration' : 'ClassDeclaration', source.indexOf('\n', token.start) < 0 ? undefined : source.indexOf('\n', token.start));
      continue;
    }
    if (language === 'lua' && word === 'function') {
      let name = i + 1; while (identifier(tokens[name + 2]) && ['.', ':'].includes(tokens[name + 1]?.text ?? '')) name += 2;
      const end = keywordEnd(i);
      if (end !== undefined) emit(name, i, end, 'FunctionDeclaration', tokens[pairs.get(name + 1) ?? name]?.end);
      continue;
    }
    if (language === 'haskell') {
      const start = lineStart(i);
      if (i !== start) continue;
      if (['data', 'newtype', 'type', 'class'].includes(word) && identifier(tokens[i + 1])) emit(i + 1, i, indentedEnd(i), word === 'class' ? 'ClassDeclaration' : 'TypeAliasDeclaration', source.indexOf('\n', token.start) < 0 ? undefined : source.indexOf('\n', token.start));
      else if (identifier(token) && /^[a-z_]/.test(word)) {
        let equal = i + 1; while (equal < tokens.length && tokens[equal]!.line === token.line && !['=', '::'].includes(tokens[equal]!.text)) equal++;
        if (tokens[equal]?.line === token.line && tokens[equal]?.text === '=') emit(i, i, indentedEnd(i), 'FunctionDeclaration', tokens[equal]!.start);
      }
      continue;
    }
    if (['python', 'ruby', 'lua'].includes(language)) continue;
    // Named declarations in brace-based languages.
    if (language === 'go' && word === 'type' && identifier(tokens[i + 1]) && ['struct', 'interface'].includes(tokens[i + 2]?.text ?? '') && tokens[i + 3]?.text === '{') {
      const end = pairs.get(i + 3);
      if (end !== undefined) emit(i + 1, i, end, tokens[i + 2]!.text === 'interface' ? 'InterfaceDeclaration' : 'ClassDeclaration', tokens[i + 3]!.start);
    }
    if (['class', 'struct', 'enum', 'interface', 'trait', 'protocol', 'object'].includes(word) && identifier(tokens[i + 1])) {
      let body = i + 2;
      while (body < tokens.length && !['{', ';'].includes(tokens[body]!.text)) body++;
      const end = pairs.get(body);
      if (end !== undefined) emit(i + 1, i, end, word === 'enum' ? 'EnumDeclaration' : ['interface', 'trait', 'protocol'].includes(word) ? 'InterfaceDeclaration' : 'ClassDeclaration', tokens[body]!.start);
    }
    if (word !== '(' || !pairs.has(i)) continue;
    const close = pairs.get(i)!;
    let name = i - 1;
    if (tokens[name]?.text === '>') {
      let depth = 1; name--;
      while (name >= 0 && depth) { if (tokens[name]!.text === '>') depth++; else if (tokens[name]!.text === '<') depth--; name--; }
    }
    if (!identifier(tokens[name]) || ['if', 'for', 'while', 'switch', 'catch', 'match', 'when', 'sizeof', 'typeof', 'synchronized', 'with'].includes(tokens[name]!.text)) continue;
    let start = lineStart(name);
    if (tokens.slice(start, name).some(item => item.text === '#')) continue;
    if (tokens.slice(start, name).some(item => ['if', 'for', 'while', 'switch', 'catch', 'match', 'when', 'synchronized', 'throw', 'yield'].includes(item.text))) continue;
    if (['c', 'cpp', 'java', 'csharp'].includes(language) && start === name && !symbols.some(symbol => symbol.kind === 'ClassDeclaration' && symbol.name === tokens[name]!.text && symbol.start < token.start && symbol.end > token.end)) continue;
    // Go methods have a receiver before their name; only func declarations qualify.
    if (language === 'go' && !tokens.slice(start, name).some(item => item.text === 'func')) continue;
    if (language === 'rust' && !tokens.slice(start, name).some(item => item.text === 'fn')) continue;
    if (language === 'swift' && !tokens.slice(start, name).some(item => ['func', 'init', 'subscript'].includes(item.text))) continue;
    if (language === 'php' && !tokens.slice(start, name).some(item => item.text === 'function')) continue;
    if (['kotlin', 'scala'].includes(language) && !tokens.slice(start, name).some(item => ['fun', 'def'].includes(item.text))) continue;
    // R's function name is on the left of an assignment, not before its parameter list.
    if (language === 'r') {
      if (tokens[name]?.text !== 'function' || !['<-', '='].includes(tokens[name - 1]?.text ?? '') || !identifier(tokens[name - 2])) continue;
      name -= 2; start = name;
    }
    let body = close + 1;
    while (body < tokens.length && !['{', ';', '=>', '=', '}'].includes(tokens[body]!.text)) {
      if (tokens[body]!.line > tokens[close]!.line + 8) break;
      if (pairs.has(body)) body = pairs.get(body)!;
      body++;
    }
    if (['kotlin', 'scala'].includes(language) && tokens[body]?.text === '=' && tokens[body + 1]?.text === '{') body++;
    if (tokens[body]?.text === '{' && pairs.has(body)) {
      // A dotted/member invocation followed by a block is not a declaration.
      if (['.', '->'].includes(tokens[name - 1]?.text ?? '')) continue;
      if (tokens.slice(start, name).some(item => ['return', 'new', '=', ':='].includes(item.text))) continue;
      emit(name, start, pairs.get(body)!, 'FunctionDeclaration', tokens[body]!.start);
    } else if ((language === 'dart' && tokens[body]?.text === '=>') || (['kotlin', 'scala'].includes(language) && tokens[body]?.text === '=')) {
      let end = body + 1; while (end + 1 < tokens.length && tokens[end]!.text !== ';' && tokens[end + 1]!.line === tokens[body]!.line) end++;
      emit(name, start, end, 'FunctionDeclaration', tokens[body]!.start);
    } else if (language === 'r') {
      emit(name, start, indentedEnd(start), 'FunctionDeclaration', tokens[close]!.end);
    }
  }
  // Its tokens already leave out comments and strings, so what is left that looks like a name is one.
  const identifiers = new IdentifierCollector();
  for (const token of tokens) if (!token.literal) identifiers.add(token.text);
  return { symbols, imports: [...new Set(imports)], identifiers: identifiers.toArray() };
}
