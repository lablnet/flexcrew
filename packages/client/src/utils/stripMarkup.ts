const MARKUP_TAG = /\[\/?(?:bold|cyan|red|green|yellow|magenta|blue|dim|inverse|primary)\]/g;

/** Strip Ink-style markup tags from command/agent output for plain-text UIs. */
export function stripMarkup(text: string): string {
  return text.replace(MARKUP_TAG, '');
}