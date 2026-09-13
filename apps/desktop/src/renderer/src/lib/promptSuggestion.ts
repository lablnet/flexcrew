/** Rules for the ghost-text suggestion in the composer. */

/** Whether the suggestion is shown: only in an empty composer of the chat it was made for, while idle. */
export function visibleSuggestion(input: { suggestion: { sessionName: string; text: string } | null; sessionName: string; draft: string; processing: boolean }): string {
  const { suggestion, sessionName, draft, processing } = input;
  if (!suggestion || suggestion.sessionName !== sessionName || processing || draft !== '') return '';
  return suggestion.text;
}

/** Whether this key press accepts the suggestion (plain Tab; anything else types as usual). */
export function acceptsSuggestion(event: { key: string; shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }, suggestion: string): boolean {
  return suggestion !== '' && event.key === 'Tab' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey;
}

export const SUGGESTION_HINT = 'Tab to use';
