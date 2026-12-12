/**
 * User-written text placed inside a prompt (a note, an app name, a language
 * name) must read as the user's own words, never as prompt structure. These
 * are the sequences that could pass for structure: code fences, chat-template
 * tokens and role tags, instruction brackets, heading or quote markers at the
 * start, and separator runs.
 */
const PROMPT_MARKERS =
  /`{3,}|~{3,}|<\|[^|<>]*\|>|<\/?\s*(?:system|user|assistant|developer|instructions?|tool)\b[^>]*>|\[\/?INST\]|<<\s*\/?\s*SYS\s*>>|^[#>\s]+|[-=_*]{3,}/gi;

/** Longest plain line kept; longer text is cut, never wrapped onto a second line. */
export const PLAIN_LINE_MAX = 500;

/**
 * The text as one plain line: whitespace (line breaks included) collapsed to
 * single spaces, control characters dropped and every prompt marker removed, repeatedly, because removing
 * one can join the pieces of another (`<sys<system>tem>`). Cut to `max`.
 */
export function plainLine(text: unknown, max = PLAIN_LINE_MAX): string {
  let out = collapse(String(text ?? ''));
  for (;;) {
    const cleaned = collapse(out.replace(PROMPT_MARKERS, ' '));
    if (cleaned === out) break;
    out = cleaned;
  }
  return Array.from(out).slice(0, Math.max(0, max)).join('').trim();
}

/** Control characters that are not whitespace (bell, escape, delete, ...): never shown, so dropped. */
const CONTROL = /[\u0000-\u0008\u000E-\u001F\u007F]/g;

function collapse(text: string): string {
  return text.replace(CONTROL, '').split(/\s+/u).filter(Boolean).join(' ');
}
