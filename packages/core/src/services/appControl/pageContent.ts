import { truncateText } from '../agent/untrustedContent.js';

// The untrusted-content markers are shared with the background browser; see `untrustedContent.ts`.
export {
  PAGE_CONTENT_CLOSE,
  PAGE_CONTENT_OPEN,
  truncateText,
  untrustedPageContent,
} from '../agent/untrustedContent.js';

/** Render a script result as bounded text; values that cannot be serialised fall back to `String`. */
export function formatScriptResult(value: unknown, maxChars: number): string {
  let text: string;
  try {
    text = value === undefined ? 'undefined' : JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    text = String(value);
  }
  return truncateText(text, maxChars);
}
