export interface DiffLine {
  type: 'add' | 'remove' | 'context' | 'hunk' | 'header';
  text: string;
  oldNo?: number;
  newNo?: number;
}

export function parseDiffLines(diffBody: string): { lines: DiffLine[]; additions: number; deletions: number } {
  const lines: DiffLine[] = [];
  let oldLineNo = 1;
  let newLineNo = 1;
  let additions = 0;
  let deletions = 0;

  for (const raw of diffBody.split(/\r?\n/)) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(raw);
    if (hunk) {
      oldLineNo = parseInt(hunk[1], 10);
      newLineNo = parseInt(hunk[2], 10);
      lines.push({ type: 'hunk', text: raw });
      continue;
    }

    if (raw.startsWith('---') || raw.startsWith('+++')) {
      lines.push({ type: 'header', text: raw });
      continue;
    }

    if (raw.startsWith('-')) {
      deletions++;
      lines.push({ type: 'remove', text: raw.slice(1), oldNo: oldLineNo });
      oldLineNo++;
      continue;
    }

    if (raw.startsWith('+')) {
      additions++;
      lines.push({ type: 'add', text: raw.slice(1), newNo: newLineNo });
      newLineNo++;
      continue;
    }

    const text = raw.startsWith(' ') ? raw.slice(1) : raw;
    lines.push({ type: 'context', text, oldNo: oldLineNo, newNo: newLineNo });
    oldLineNo++;
    newLineNo++;
  }

  return { lines, additions, deletions };
}
