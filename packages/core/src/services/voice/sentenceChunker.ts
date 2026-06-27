/**
 * Streaming markdown-to-speech sentence chunker for low-latency Cascade TTS.
 *
 * Strips markdown syntax and fenced code blocks so TTS reads crisp spoken prose,
 * avoids splitting on common abbreviations or decimals, and emits complete sentences
 * as soon as terminal punctuation arrives during token streaming.
 */

const ABBREVIATIONS = new Set([
  'mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'vs', 'etc',
  'e.g', 'i.e', 'fig', 'no', 'vol', 'inc', 'ltd', 'co', 'approx',
]);

const CODE_BLOCK_SPOKEN_CUE = 'I included the code in the transcript.';

/** Convert markdown prose into clean, naturally spoken plain text. */
export function sanitizeForSpeech(raw: string): string {
  let text = raw;
  // Replace complete fenced code blocks with a brief spoken cue.
  text = text.replace(/```[\s\S]*?```/g, ` ${CODE_BLOCK_SPOKEN_CUE} `);
  // Strip markdown links [label](url) -> label.
  text = text.replace(/\[([^\]]+)\]\((?:https?:\/\/|file:\/\/|mailto:)[^)]+\)/g, '$1');
  // Replace bare URLs with a brief spoken cue while preserving trailing sentence punctuation.
  text = text.replace(/https?:\/\/[^\s)]+?(?=[.,!?;:]*(?:\s|$|\)))/g, 'the link in the transcript');
  // Strip inline code ticks, bold/italic markers, headers, blockquotes, list bullets.
  text = text.replace(/`([^`]+)`/g, '$1');
  text = text.replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, '$1');
  text = text.replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+\.\s+)/gm, '');
  // Drop markdown table separator rows and pipe noise.
  text = text.replace(/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*$/gm, ' ');
  text = text.replace(/\|/g, ', ');
  return text.replace(/\s+/g, ' ').trim();
}

function endsWithAbbreviation(segment: string): boolean {
  const match = segment.trimEnd().match(/([A-Za-z.]+)\.$/);
  if (!match) return false;
  const token = match[1]!.toLowerCase();
  return ABBREVIATIONS.has(token) || token.length === 1;
}

export class StreamingSentenceChunker {
  private buffer = '';
  private inCodeFence = false;
  private emittedCodeCue = false;
  private readonly minChars: number;
  private readonly maxChars: number;

  constructor(options?: { minChars?: number; maxChars?: number }) {
    this.minChars = options?.minChars ?? 24;
    this.maxChars = options?.maxChars ?? 260;
  }

  /** Feed newly streamed text delta and receive any complete speakable sentences. */
  push(delta: string): string[] {
    if (!delta) return [];
    const emitted: string[] = [];
    this.buffer += delta;

    // Handle code fences incrementally so raw source code is never spoken aloud.
    while (true) {
      const fenceIdx = this.buffer.indexOf('```');
      if (fenceIdx === -1) break;

      if (!this.inCodeFence) {
        const before = this.buffer.slice(0, fenceIdx);
        this.buffer = this.buffer.slice(fenceIdx + 3);
        this.inCodeFence = true;
        this.emittedCodeCue = false;
        const cleaned = sanitizeForSpeech(before);
        if (cleaned) emitted.push(cleaned);
      } else {
        this.buffer = this.buffer.slice(fenceIdx + 3);
        this.inCodeFence = false;
        if (!this.emittedCodeCue) {
          emitted.push(CODE_BLOCK_SPOKEN_CUE);
          this.emittedCodeCue = true;
        }
      }
    }

    if (this.inCodeFence) {
      // Keep only the tail in case a closing ``` splits across chunks.
      if (this.buffer.length > 8) this.buffer = this.buffer.slice(-8);
      return emitted;
    }

    // Extract complete sentences from the non-code buffer.
    let scanFrom = 0;
    while (scanFrom < this.buffer.length) {
      const slice = this.buffer.slice(scanFrom);
      const newlineIdx = slice.indexOf('\n');
      const punctMatch = slice.match(/[.!?](?:\s|$)/);
      const punctIdx = punctMatch?.index ?? -1;

      let cut = -1;
      if (newlineIdx !== -1 && (punctIdx === -1 || newlineIdx < punctIdx)) {
        cut = scanFrom + newlineIdx + 1;
      } else if (punctIdx !== -1) {
        const candidateEnd = scanFrom + punctIdx + 1;
        const candidate = this.buffer.slice(0, candidateEnd);
        const nextChar = this.buffer[candidateEnd] ?? '';
        const prevChar = this.buffer[candidateEnd - 2] ?? '';
        const isDecimal = prevChar >= '0' && prevChar <= '9' && nextChar >= '0' && nextChar <= '9';
        if (isDecimal || endsWithAbbreviation(candidate)) {
          scanFrom = candidateEnd;
          continue;
        }
        cut = candidateEnd;
      }

      if (cut === -1) {
        // Hard wrap overly long unpunctuated run-on text at a whitespace boundary.
        if (this.buffer.length >= this.maxChars) {
          const spaceIdx = this.buffer.lastIndexOf(' ', this.maxChars);
          cut = spaceIdx > this.minChars ? spaceIdx + 1 : this.maxChars;
        } else {
          break;
        }
      }

      const rawSentence = this.buffer.slice(0, cut);
      const cleanSentence = sanitizeForSpeech(rawSentence);
      if (cleanSentence.length >= this.minChars || rawSentence.includes('\n')) {
        this.buffer = this.buffer.slice(cut);
        scanFrom = 0;
        if (cleanSentence) emitted.push(cleanSentence);
      } else {
        scanFrom = cut;
      }
    }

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
    this.inCodeFence = false;
    this.emittedCodeCue = false;
  }
}
