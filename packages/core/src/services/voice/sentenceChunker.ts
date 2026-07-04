/**
 * Streaming markdown-to-speech sentence chunker for low-latency Cascade TTS.
 *
 * Strips markdown syntax and fenced code blocks so TTS reads crisp spoken prose,
 * avoids splitting on common abbreviations, decimals, or URLs that arrive split
 * across stream deltas, and emits complete sentences as soon as terminal
 * punctuation (ASCII or CJK) is confirmed by the following character.
 */

/** Abbreviations that never end a sentence regardless of letter case. */
const ANY_CASE_ABBREVIATIONS = new Set(['e.g', 'i.e', 'vs', 'cf', 'approx']);

/**
 * Abbreviations recognised only when capitalised exactly like this. Lowercase
 * spellings ("no", "co", "st") are ordinary words and may end a sentence.
 */
const CAPITALISED_ABBREVIATIONS = new Set([
  'Mr', 'Mrs', 'Ms', 'Dr', 'Prof', 'Sr', 'Jr', 'St', 'Mt', 'Inc', 'Ltd', 'Co', 'Corp', 'Fig', 'Vol',
]);

/** Abbreviations that are only abbreviations when a number follows ("No. 5", "pp. 12"). */
const NUMERIC_ABBREVIATIONS = new Set(['No', 'Nos', 'pp', 'Pp']);

const CODE_BLOCK_SPOKEN_CUE = 'I included the code in the transcript.';

/**
 * Sentence terminators. ASCII `.!?…` only end a sentence when whitespace follows
 * (so "3.14" and "example.com" never split); CJK `。！？` need no whitespace but do
 * need one more character so a trailing closing quote can be attached.
 */
const TERMINATOR = /([.!?…]+["'”’)\]]*)(?=\s)|([。！？]+[」』”’）)\]]*)(?=[\s\S])/;

/** A fence opener/closer: up to three spaces of indent then ``` at the start of a line. */
const LINE_FENCE = /\n[ \t]{0,3}```/;

/** Matches a line prefix that may still grow into a fence once more text arrives. */
const PARTIAL_FENCE_LINE = /^[ \t]{0,3}`{0,3}$/;

/** Convert markdown prose into clean, naturally spoken plain text. */
export function sanitizeForSpeech(raw: string): string {
  let text = raw;
  // Replace complete fenced code blocks with a brief spoken cue.
  text = text.replace(/```[\s\S]*?```/g, ` ${CODE_BLOCK_SPOKEN_CUE} `);
  // Strip markdown links [label](url) -> label.
  text = text.replace(/\[([^\]]+)\]\((?:https?:\/\/|file:\/\/|mailto:)[^)]+\)/g, '$1');
  // Replace bare URLs with a brief spoken cue while preserving trailing sentence punctuation.
  text = text.replace(/https?:\/\/[^\s)]+?(?=[.,!?;:]*(?:\s|$|\)))/g, 'the link in the transcript');
  // Strip inline code ticks; any stray backticks left over are never spoken.
  text = text.replace(/`([^`]+)`/g, '$1');
  text = text.replace(/`+/g, '');
  // Strip only real emphasis pairs: the opener must not follow a word character and
  // must hug the text, so snake_case identifiers and "2 * 3 * 4" stay intact.
  text = text.replace(
    /(^|[^\w*_~])(\*\*\*|\*\*|\*|___|__|_|~~)(?=\S)([^\n]*?\S)\2(?![\w*_~])/g,
    '$1$3'
  );
  text = text.replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+\.\s+)/gm, '');
  // Drop markdown table separator rows and pipe noise.
  text = text.replace(/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*$/gm, ' ');
  text = text.replace(/\|/g, ', ');
  return text.replace(/\s+/g, ' ').trim();
}

type TerminatorVerdict = 'end' | 'abbreviation' | 'wait';

/**
 * Decide whether a `.` that ends `segment` closes a sentence, given the text that
 * follows it. Returns `'wait'` when the answer depends on characters not yet streamed.
 */
function classifyPeriod(segment: string, following: string): TerminatorVerdict {
  const match = segment.match(/(?:^|[^A-Za-z.])([A-Za-z]+(?:\.[A-Za-z]+)*)\.$/);
  if (!match) return 'end';
  const token = match[1]!;
  const next = following.trimStart();

  if (ANY_CASE_ABBREVIATIONS.has(token.toLowerCase())) return 'abbreviation';
  if (CAPITALISED_ABBREVIATIONS.has(token)) return 'abbreviation';
  if (NUMERIC_ABBREVIATIONS.has(token)) {
    if (!next) return 'wait';
    return /^\d/.test(next) ? 'abbreviation' : 'end';
  }
  // Capitalised initials such as "J. R. Smith" (excluding the pronoun "I").
  if (/^[A-Z]$/.test(token) && token !== 'I') {
    if (!next) return 'wait';
    return /^[A-Z]/.test(next) ? 'abbreviation' : 'end';
  }
  return 'end';
}

/** Whether the UTF-16 code unit is the first half of a surrogate pair. */
function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

export class StreamingSentenceChunker {
  private buffer = '';
  /** Whether `buffer[0]` sits at the start of a line (required for fence detection). */
  private bufferAtLineStart = true;
  private inCodeFence = false;
  private emittedCodeCue = false;
  private readonly minChars: number;
  private readonly maxChars: number;

  constructor(options?: { minChars?: number; maxChars?: number }) {
    this.minChars = options?.minChars ?? 24;
    this.maxChars = Math.max(options?.maxChars ?? 260, 8);
  }

  /** Feed newly streamed text delta and receive any complete speakable sentences. */
  push(delta: string): string[] {
    if (!delta) return [];
    const emitted: string[] = [];
    this.buffer += delta;

    this.consumeFences(emitted);
    if (this.inCodeFence) return emitted;

    this.extractSentences(emitted);
    return emitted;
  }

  /** Flush any remaining buffered text when the assistant turn finishes. */
  flush(): string[] {
    const out: string[] = [];
    if (this.inCodeFence) {
      if (!this.emittedCodeCue) out.push(CODE_BLOCK_SPOKEN_CUE);
      this.reset();
      return out;
    }
    const clean = sanitizeForSpeech(this.buffer);
    this.reset();
    if (clean) out.push(clean);
    return out;
  }

  /** Clear state immediately (e.g. on user barge-in / interruption). */
  reset(): void {
    this.buffer = '';
    this.bufferAtLineStart = true;
    this.inCodeFence = false;
    this.emittedCodeCue = false;
  }

  /**
   * Locate the next line-start ``` fence in the buffer. Returns the index where the
   * fence line begins and the index just past the backticks, or null.
   */
  private findFence(): { lineStart: number; end: number } | null {
    // Prefix a virtual newline when the buffer starts a line so one regex covers both cases.
    const prefix = this.bufferAtLineStart ? '\n' : '';
    const match = LINE_FENCE.exec(prefix + this.buffer);
    if (!match) return null;
    const offset = prefix.length;
    const lineStart = Math.max(0, match.index + 1 - offset);
    return { lineStart, end: match.index + match[0].length - offset };
  }

  /** Handle code fences incrementally so raw source code is never spoken aloud. */
  private consumeFences(emitted: string[]): void {
    while (true) {
      const fence = this.findFence();
      if (!fence) break;
      if (!this.inCodeFence) {
        const cleaned = sanitizeForSpeech(this.buffer.slice(0, fence.lineStart));
        if (cleaned) emitted.push(cleaned);
        this.inCodeFence = true;
        this.emittedCodeCue = false;
      } else {
        this.inCodeFence = false;
        if (!this.emittedCodeCue) {
          emitted.push(CODE_BLOCK_SPOKEN_CUE);
          this.emittedCodeCue = true;
        }
      }
      // Text right after the backticks (info string or trailing prose) is mid-line.
      this.buffer = this.buffer.slice(fence.end);
      this.bufferAtLineStart = false;
    }

    if (this.inCodeFence) this.trimCodeBuffer();
  }

  /**
   * Inside a fence, discard code but keep the current partial line when it could still
   * become a closing fence, so memory stays bounded regardless of code length.
   */
  private trimCodeBuffer(): void {
    const lastNewline = this.buffer.lastIndexOf('\n');
    const atLineStart = lastNewline !== -1 || this.bufferAtLineStart;
    const tail = lastNewline === -1 ? this.buffer : this.buffer.slice(lastNewline + 1);
    if (atLineStart && PARTIAL_FENCE_LINE.test(tail)) {
      this.buffer = tail;
      this.bufferAtLineStart = true;
    } else {
      this.buffer = '';
      this.bufferAtLineStart = false;
    }
  }

  /** Remove `cut` characters from the buffer, emitting their spoken form when non-empty. */
  private consume(cut: number, emitted: string[]): void {
    const raw = this.buffer.slice(0, cut);
    this.buffer = this.buffer.slice(cut);
    this.bufferAtLineStart = raw.endsWith('\n');
    const clean = sanitizeForSpeech(raw);
    if (clean) emitted.push(clean);
  }

  /** Choose a forced cut point for long unpunctuated text; always at least one character. */
  private hardWrapCut(): number {
    const spaceIdx = this.buffer.lastIndexOf(' ', this.maxChars);
    let cut = spaceIdx > this.minChars ? spaceIdx + 1 : this.maxChars;
    // Never separate the two halves of an emoji or other astral-plane character.
    if (cut < this.buffer.length && isHighSurrogate(this.buffer.charCodeAt(cut - 1))) cut += 1;
    return Math.max(1, Math.min(cut, this.buffer.length));
  }

  /** Extract complete sentences from the non-code buffer. */
  private extractSentences(emitted: string[]): void {
    let scanFrom = 0;
    while (this.buffer.length > 0) {
      const slice = this.buffer.slice(scanFrom);
      const newlineIdx = slice.indexOf('\n');
      const punctMatch = TERMINATOR.exec(slice);
      const punctIdx = punctMatch?.index ?? -1;

      let cut = -1;
      if (newlineIdx !== -1 && (punctIdx === -1 || newlineIdx < punctIdx)) {
        cut = scanFrom + newlineIdx + 1;
      } else if (punctMatch) {
        const candidateEnd = scanFrom + punctIdx + punctMatch[0].length;
        const isPeriod = punctMatch[0].startsWith('.') && !punctMatch[0].startsWith('..');
        const verdict = isPeriod
          ? classifyPeriod(this.buffer.slice(0, scanFrom + punctIdx + 1), this.buffer.slice(candidateEnd))
          : 'end';
        if (verdict === 'abbreviation') {
          scanFrom = candidateEnd;
          continue;
        }
        // 'wait' leaves cut at -1 until the next delta disambiguates the period.
        if (verdict === 'end') cut = candidateEnd;
      }

      if (cut === -1) {
        if (this.buffer.length < this.maxChars) break;
        // Forced hard wrap: always consume, even if the text sanitizes to nothing,
        // so whitespace-only or markup-only runs can never stall the loop.
        this.consume(this.hardWrapCut(), emitted);
        scanFrom = 0;
        continue;
      }

      const rawSentence = this.buffer.slice(0, cut);
      if (sanitizeForSpeech(rawSentence).length >= this.minChars || rawSentence.includes('\n')) {
        this.consume(cut, emitted);
        scanFrom = 0;
      } else {
        // Too short to speak alone; merge with the next sentence.
        scanFrom = cut;
      }
    }
  }
}
