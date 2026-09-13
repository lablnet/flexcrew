/** Quote one POSIX shell argument without permitting expansion or command substitution. The one copy: a null character is refused. */
export function shellQuote(value: string): string {
  if (value.includes('\0')) throw new Error('A value contains a null character.');
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export type QuoteShell = 'posix' | 'cmd';

/** The shell that runs a command line on THIS computer: `cmd.exe` on Windows, a POSIX shell elsewhere. */
export const localQuoteShell = (platform: NodeJS.Platform = process.platform): QuoteShell => (platform === 'win32' ? 'cmd' : 'posix');

/**
 * Quote one argument for the given shell. `cmd.exe` ignores single quotes and acts on `& | < > ^ % !`, so
 * there a plain argument is wrapped in double quotes, and one that holds such a character (or a double quote)
 * is refused rather than put on a line where it would run something.
 */
export function quoteFor(shell: QuoteShell, value: string): string {
  if (shell === 'posix') return shellQuote(value);
  // `$` and the backtick are live inside double quotes in PowerShell, and a trailing `\` would escape the closing quote.
  if (/[&|<>^%!"'`$\r\n\0]/.test(value) || value.endsWith('\\')) throw new Error('This value has a character that cannot be passed safely to cmd.exe.');
  return /^[A-Za-z0-9_./:=@+,-]+$/.test(value) ? value : `"${value}"`;
}
