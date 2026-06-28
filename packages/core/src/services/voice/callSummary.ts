/**
 * "Call summary when you hang up": pure rules for turning a finished voice call's transcript into a
 * short assistant note (what was discussed, decisions, follow-ups) for the chat.
 *
 * Hosts own the model call and the history write; everything here is deterministic and side-effect
 * free so the same rules apply to Cascade (chat-model) and live (OpenAI/Gemini) calls.
 */

/** One line of a finished call, as shown in the call's captions. */
export interface CallTranscriptEntry {
  role: 'user' | 'assistant' | 'tool';
  text: string;
}

/** Most entries one summary request may carry (a very long call keeps its latest lines). */
export const CALL_SUMMARY_MAX_ENTRIES = 400;
/** Longest single entry accepted for a summary request. */
export const CALL_SUMMARY_MAX_ENTRY_CHARS = 4_000;
/** Default transcript budget sent to the model (~3k tokens). */
export const CALL_SUMMARY_TRANSCRIPT_CHARS = 12_000;
/** Fewest user + assistant words for a call to be worth a summary ("hello / hi" calls are skipped). */
export const CALL_SUMMARY_MIN_WORDS = 25;
/** Longest summary stored in the chat; a runaway model answer is cut here. */
export const CALL_SUMMARY_MAX_CHARS = 4_000;

/** Heading that makes a call summary recognisable in the chat. */
export const CALL_SUMMARY_HEADING = '**📞 Call summary**';

const SPEAKER_LABELS: Record<CallTranscriptEntry['role'], string> = {
  user: 'You',
  assistant: 'FlexCrew',
  tool: 'Action',
};

const TRUNCATION_MARKER = '[Earlier part of the call omitted]';

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/u).length : 0;
}

/**
 * True only when the call had a real exchange: at least one user and one assistant line with words,
 * and enough spoken words in total that a summary adds something.
 */
export function shouldSummarizeCall(entries: readonly CallTranscriptEntry[]): boolean {
  let userWords = 0;
  let assistantWords = 0;
  for (const entry of entries) {
    if (entry.role === 'user') userWords += countWords(entry.text);
    else if (entry.role === 'assistant') assistantWords += countWords(entry.text);
  }
  return userWords > 0 && assistantWords > 0 && userWords + assistantWords >= CALL_SUMMARY_MIN_WORDS;
}

/**
 * Normalise raw call captions for a summary request: drop empty lines, collapse whitespace, cap each
 * line and keep only the latest {@link CALL_SUMMARY_MAX_ENTRIES} entries.
 */
export function toCallSummaryEntries(
  entries: ReadonlyArray<{ role: CallTranscriptEntry['role']; text: string }>
): CallTranscriptEntry[] {
  const cleaned: CallTranscriptEntry[] = [];
  for (const entry of entries) {
    const text = entry.text.replace(/\s+/gu, ' ').trim();
    if (!text) continue;
    cleaned.push({ role: entry.role, text: text.slice(0, CALL_SUMMARY_MAX_ENTRY_CHARS) });
  }
  return cleaned.slice(-CALL_SUMMARY_MAX_ENTRIES);
}

/**
 * Render the transcript as labelled lines ("You:", "FlexCrew:", "Action:"). When it exceeds
 * `maxChars` the END of the call is kept (where decisions and next steps usually are) and a marker
 * notes the omission.
 */
export function formatCallTranscript(entries: readonly CallTranscriptEntry[], maxChars = CALL_SUMMARY_TRANSCRIPT_CHARS): string {
  const lines = entries
    .map((entry) => ({ label: SPEAKER_LABELS[entry.role], text: entry.text.replace(/\s+/gu, ' ').trim() }))
    .filter((line) => line.text.length > 0)
    .map((line) => `${line.label}: ${line.text}`);
  const full = lines.join('\n');
  if (full.length <= maxChars) return full;

  const budget = Math.max(0, maxChars - TRUNCATION_MARKER.length - 1);
  const kept: string[] = [];
  let used = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!;
    const cost = line.length + (kept.length > 0 ? 1 : 0);
    if (used + cost > budget) {
      // Nothing fits whole (one huge final line): keep its tail so the summary still has context.
      if (kept.length === 0 && budget > 0) kept.unshift(`…${line.slice(-(budget - 1))}`);
      break;
    }
    kept.unshift(line);
    used += cost;
  }
  return [TRUNCATION_MARKER, ...kept].join('\n');
}

/** Instruction for a one-shot model answer that turns a formatted transcript into the note body. */
export function buildCallSummaryPrompt(transcript: string): string {
  return [
    'A voice call between the user ("You") and FlexCrew just ended. Write a SHORT markdown note about it for the chat.',
    '',
    'Use exactly these sections, in this order, each as a bold label on its own line:',
    '**Summary** — 2 to 4 bullets on what was discussed.',
    '**Decisions** — bullets for anything that was decided or agreed.',
    '**Follow-ups** — tasks still to do, each as "- [ ] task".',
    '',
    'Rules:',
    '- Leave out Decisions or Follow-ups entirely when there are none.',
    '- Write in the same language the call was held in.',
    '- Only use facts from the transcript; never invent names, numbers, dates or tasks.',
    '- No preamble, no closing remarks, no title — start directly with **Summary**.',
    '- "Action:" lines are things FlexCrew did during the call; mention them only if they matter.',
    '',
    'Transcript:',
    '"""',
    transcript,
    '"""',
  ].join('\n');
}

export interface CallSummaryMessageOptions {
  /** Short human label such as "4 min"; shown next to the heading. */
  durationLabel?: string;
}

/** Plain duration label for the heading, e.g. "45 sec", "4 min", "1 h 5 min". Undefined when unknown. */
export function formatCallDuration(seconds: number | undefined): string | undefined {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return undefined;
  const total = Math.round(seconds);
  if (total < 60) return `${total} sec`;
  const minutes = Math.round(total / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** Strip wrappers models like to add: a fenced block around the answer or a repeated heading. */
function normalizeSummaryBody(summary: string): string {
  let body = summary.trim();
  const fenced = /^```(?:markdown|md)?\s*\n([\s\S]*?)\n?```$/u.exec(body);
  if (fenced) body = fenced[1]!.trim();
  // Drop a leading title line the model added despite the instructions ("# Call summary", "Call summary:").
  body = body.replace(/^(?:#{1,6}\s*)?\**\s*(?:📞\s*)?call summary\s*\**:?\s*\n+/iu, '').trim();
  if (body.length > CALL_SUMMARY_MAX_CHARS) body = `${body.slice(0, CALL_SUMMARY_MAX_CHARS).trimEnd()}…`;
  return body;
}

/**
 * Final assistant message content: the recognisable heading (plus duration when known) and the
 * model's note. Returns `null` for empty or whitespace-only model output so nothing blank is stored.
 */
export function formatCallSummaryMessage(summary: string, options: CallSummaryMessageOptions = {}): string | null {
  const body = normalizeSummaryBody(summary);
  if (!body) return null;
  const duration = options.durationLabel?.trim();
  const heading = duration ? `${CALL_SUMMARY_HEADING} · ${duration}` : CALL_SUMMARY_HEADING;
  return `${heading}\n\n${body}`;
}

/** Outcome of "add a call summary when you hang up"; never an error, since the call has already ended. */
export type CallSummaryResult =
  | { added: true }
  | { added: false; reason: 'disabled' | 'too-short' | 'session-changed' | 'empty' | 'failed'; error?: string };
