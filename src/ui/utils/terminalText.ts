const MARKUP_TAG = /\[\/?(?:bold|cyan|red|green|yellow|magenta|blue|dim|inverse)\]/g;

export function stripMarkup(text: string): string {
  return text.replace(MARKUP_TAG, '');
}

/**
 * Wrap a single line to the terminal width. Markup is kept on the first segment only.
 */
export function wrapLineToWidth(line: string, width: number): string[] {
  if (width <= 0) return [line];

  const plain = stripMarkup(line);
  if (plain.length <= width) return [line];

  const segments: string[] = [];
  let remaining = plain;
  let isFirst = true;

  while (remaining.length > 0) {
    if (remaining.length <= width) {
      segments.push(isFirst ? line : remaining);
      break;
    }

    let breakAt = width;
    if (remaining[width] !== ' ') {
      const lastSpace = remaining.lastIndexOf(' ', width);
      if (lastSpace > Math.floor(width * 0.4)) {
        breakAt = lastSpace;
      }
    }

    const chunk = remaining.slice(0, breakAt).trimEnd();
    segments.push(isFirst ? line.slice(0, chunk.length) || chunk : chunk);
    remaining = remaining.slice(breakAt).trimStart();
    isFirst = false;
  }

  return segments.length > 0 ? segments : [line];
}

export function flattenBlocksToRows(blocks: string[], width: number): string[] {
  const rows: string[] = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    for (const line of lines) {
      rows.push(...wrapLineToWidth(line, width));
    }
  }
  return rows;
}