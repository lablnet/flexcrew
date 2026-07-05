// CSI, OSC (terminated by BEL or ST) and two-character escape sequences.
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g;

/** Remove terminal escape sequences so output can be shown as plain text or read by the agent. */
export function stripAnsi(text: string): string {
  return text.replace(ANSI, '');
}

/** Apply carriage returns and backspaces the way a terminal would, for plain-text display. */
export function normalizeTerminalText(text: string): string {
  return stripAnsi(text)
    .replace(/\r\n/g, '\n')
    .split('\n')
    // A lone carriage return rewinds the line (progress bars): keep what was written last.
    .map(line => line.slice(line.lastIndexOf('\r') + 1))
    .join('\n');
}

/** Keeps the most recent output of a tab, bounded by characters; the oldest text drops first. */
export class TerminalOutputBuffer {
  private text = '';
  private dropped = 0;

  constructor(private readonly maxChars: number) {}

  append(data: string): void {
    this.text += data;
    const overflow = this.text.length - this.maxChars;
    if (overflow > 0) {
      this.text = this.text.slice(overflow);
      this.dropped += overflow;
    }
  }

  /** Everything still held, raw. */
  raw(): string {
    return this.text;
  }

  /** Whether older output has been dropped. */
  get truncated(): boolean {
    return this.dropped > 0;
  }

  /** The last `lines` lines as plain text. */
  tail(lines: number): string {
    const all = normalizeTerminalText(this.text).split('\n');
    // A trailing newline leaves one empty entry that is not a line of output.
    if (all.at(-1) === '') all.pop();
    return all.slice(-Math.max(1, lines)).join('\n');
  }

  clear(): void {
    this.text = '';
    this.dropped = 0;
  }
}
