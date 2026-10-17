export interface SourceToken {
  text: string;
  start: number;
  end: number;
  line: number;
  column: number;
  literal?: boolean;
}

/**
 * Conservative lexical scanner: comments and quoted contents cannot create declarations or braces.
 * This is structural navigation, not a replacement for a language compiler or semantic index.
 */
export function tokenizeSource(language: string, source: string): SourceToken[] {
  const tokens: SourceToken[] = [];
  let offset = 0;
  let line = 1;
  let column = 0;
  function advance(end: number): void {
    while (offset < end) {
      if (source[offset] === '\n') { line++; column = 0; } else column++;
      offset++;
    }
  }
  while (offset < source.length) {
    const char = source[offset]!;
    const next = source[offset + 1];
    if (/\s/.test(char)) { advance(offset + 1); continue; }
    const hashComment = ['python', 'ruby', 'r'].includes(language) && char === '#';
    const dashComment = ['haskell', 'lua'].includes(language) && char === '-' && next === '-';
    if (hashComment || dashComment || (!['python', 'ruby', 'r', 'haskell', 'lua'].includes(language) && char === '/' && next === '/')) {
      const luaComment = language === 'lua' ? source.slice(offset).match(/^--\[(=*)\[/) : null;
      if (luaComment) {
        const delimiter = ']' + luaComment[1] + ']';
        const close = source.indexOf(delimiter, offset + luaComment[0].length); advance(close < 0 ? source.length : close + delimiter.length);
      } else {
        const end = source.indexOf('\n', offset); advance(end < 0 ? source.length : end);
      }
      continue;
    }
    const haskellComment = language === 'haskell' && source.startsWith('{-', offset);
    if (source.startsWith('/*', offset) || haskellComment) {
      const open = haskellComment ? '{-' : '/*';
      const close = haskellComment ? '-}' : '*/';
      let depth = 1; let end = offset + 2;
      while (end < source.length && depth) {
        if (source.startsWith(open, end)) { depth++; end += 2; }
        else if (source.startsWith(close, end)) { depth--; end += 2; }
        else end++;
      }
      advance(end); continue;
    }
    if (language === 'ruby' && column === 0 && source.startsWith('=begin', offset)) {
      const close = source.indexOf('\n=end', offset + 6); advance(close < 0 ? source.length : close + 5); continue;
    }
    const start = offset; const startLine = line; const startColumn = column;
    const luaString = language === 'lua' ? source.slice(offset).match(/^\[(=*)\[/) : null;
    if (luaString) {
      const delimiter = ']' + luaString[1] + ']';
      const close = source.indexOf(delimiter, offset + luaString[0].length);
      advance(close < 0 ? source.length : close + delimiter.length);
      tokens.push({ text: source.slice(start, offset), start, end: offset, line: startLine, column: startColumn, literal: true });
      continue;
    }
    const symbol = language === 'ruby' ? source.slice(offset).match(/^:[A-Za-z_]\w*[!?]?/) : null;
    if (symbol) {
      advance(offset + symbol[0].length);
      tokens.push({ text: symbol[0], start, end: offset, line: startLine, column: startColumn, literal: true });
      continue;
    }
    const heredoc = ['ruby', 'php'].includes(language) ? source.slice(offset).match(language === 'php' ? /^<<<['"]?([A-Za-z_]\w*)['"]?/ : /^<<[-~]?['"]?([A-Za-z_]\w*)['"]?/) : null;
    if (heredoc) {
      // A heredoc ends on a line holding only its marker, with an optional `;`. Compared as text, not as a pattern built from the file's own words.
      const marker = heredoc[1]!;
      const terminator = { test: (line: string): boolean => { const text = line.trim(); return text === marker || text === marker + ';'; } };
      let end = source.indexOf('\n', offset);
      while (end >= 0 && end < source.length) {
        const nextLine = source.indexOf('\n', end + 1);
        const lineEnd = nextLine < 0 ? source.length : nextLine;
        if (terminator.test(source.slice(end + 1, lineEnd))) { end = lineEnd; break; }
        end = nextLine;
      }
      advance(end < 0 ? source.length : end);
      tokens.push({ text: source.slice(start, offset), start, end: offset, line: startLine, column: startColumn, literal: true });
      continue;
    }
    // Rust raw strings can contain arbitrary quotes and braces without escaping.
    const rawRust = language === 'rust' ? source.slice(offset).match(/^(?:br|r)(#{0,32})"/) : null;
    const rawCpp = language === 'cpp' ? source.slice(offset).match(/^(?:u8|u|U|L)?R"([^\s()\\]{0,16})\(/) : null;
    if (rawRust || rawCpp) {
      const prefix = (rawRust ?? rawCpp)!;
      const close = rawRust ? '"' + prefix[1] : ')' + prefix[1] + '"';
      const end = source.indexOf(close, offset + prefix[0].length);
      advance(end < 0 ? source.length : end + close.length);
      tokens.push({ text: source.slice(start, offset), start, end: offset, line: startLine, column: startColumn, literal: true });
      continue;
    }
    // Rust lifetimes and Haskell identifier primes are not quoted strings.
    const lifetime = language === 'rust' && char === "'" && /^'[A-Za-z_]\w*(?!')/.test(source.slice(offset)) && !/^'[A-Za-z_]'/.test(source.slice(offset));
    if ((char === '"' || char === "'" || char === '`') && !lifetime) {
      const triple = source.startsWith(char.repeat(3), offset);
      const delimiter = triple ? char.repeat(3) : char;
      let end = offset + delimiter.length;
      while (end < source.length) {
        if (source[end] === '\\' && !(language === 'go' && char === '`')) { end += 2; continue; }
        if (source.startsWith(delimiter, end)) { end += delimiter.length; break; }
        end++;
      }
      advance(Math.min(end, source.length));
      tokens.push({ text: source.slice(start, offset), start, end: offset, line: startLine, column: startColumn, literal: true });
      continue;
    }
    const identifier = source.slice(offset).match(/^[\p{L}_$][\p{L}\p{N}_$]*[!?]?/u);
    if (identifier) advance(offset + identifier[0].length);
    else {
      const operator = ['::', '->', '=>', '<-', ':=', '==', '!=', '<=', '>=', '<<', '>>'].find(value => source.startsWith(value, offset));
      advance(offset + (operator?.length ?? 1));
    }
    tokens.push({ text: source.slice(start, offset), start, end: offset, line: startLine, column: startColumn });
  }
  return tokens;
}
