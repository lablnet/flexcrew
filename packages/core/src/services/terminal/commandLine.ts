/** Rules for a command line the user asks to run from chat (the Run button on a code block). */

export const MAX_COMMAND_LENGTH = 4000;

/** Fence languages whose single-line blocks may offer Run. */
export const RUNNABLE_SHELL_LANGUAGES: readonly string[] = ['bash', 'sh', 'zsh', 'shell', 'console'];

// C0 controls and DEL except tab: a "single line" with an escape or carriage return is not one.
// Also C1 controls, line/paragraph separators and format characters (bidi overrides, zero-width): what the user
// reads on the button is not what would run.
const CONTROL = /[\p{Cc}\p{Cf}\u2028\u2029]/u;

/**
 * The command a code block may run, or null when the block gets Copy only. A block is runnable
 * when it is tagged as shell and holds exactly one command line (a leading `$ ` prompt is dropped).
 */
export function runnableCommand(language: string | undefined, code: string): string | null {
  if (!language || !RUNNABLE_SHELL_LANGUAGES.includes(language.toLowerCase())) return null;
  const lines = code.replace(/\r\n/g, '\n').split('\n').filter(line => line.trim() !== '');
  if (lines.length !== 1) return null;
  const line = lines[0]!.trim().replace(/^\$\s+/, '');
  // A trailing backslash continues onto a line the block does not have.
  if (!line || line.endsWith('\\')) return null;
  return isValidCommandLine(line) ? line : null;
}

/** Host-side check of a command line received from a renderer or client. */
export function isValidCommandLine(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= MAX_COMMAND_LENGTH && !CONTROL.test(value.replace(/\t/g, ' '));
}
