import { languageForPath } from '../catalog/languages.js';

/** One line that uses a name. */
export interface WordLine {
  line: number;
  text: string;
}

const NAME = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
const COMMENT_PREFIXES: Readonly<Record<string, readonly string[]>> = {
  python: ['#'], ruby: ['#'], r: ['#'], php: ['//', '#', '*', '/*'],
  lua: ['--'], haskell: ['--'],
};
const C_LIKE = ['//', '*', '/*'];

/** Whether text is a plain identifier, the only kind of name a reference search can look for. */
export function isPlainName(name: string): boolean {
  return NAME.test(name);
}

/** A line that holds nothing but a comment, which mentions names without using them. */
export function isCommentLine(language: string, line: string): boolean {
  const trimmed = line.trimStart();
  return (COMMENT_PREFIXES[language] ?? C_LIKE).some(prefix => trimmed.startsWith(prefix));
}

const escape = (name: string): string => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The lines of a file where `name` appears as a whole word, in this exact case. Lines that are only
 * a comment are skipped, and so is `skipLine` (the line that declares the name, so a definition is
 * not listed as a use of itself). This is a text match: it cannot tell two things of the same name
 * apart, and it can match inside a string, which the caller says when it reports.
 */
export function findWordLines(path: string, text: string, name: string, skipLine?: number): WordLine[] {
  if (!text.includes(name)) return [];
  const language = languageForPath(path)?.id ?? '';
  const word = new RegExp(`(?<![\\p{L}\\p{N}_$])${escape(name)}(?![\\p{L}\\p{N}_$])`, 'u');
  const found: WordLine[] = [];
  text.split('\n').forEach((line, index) => {
    if (index + 1 === skipLine || !word.test(line) || isCommentLine(language, line)) return;
    found.push({ line: index + 1, text: line.trim().slice(0, 200) });
  });
  return found;
}
