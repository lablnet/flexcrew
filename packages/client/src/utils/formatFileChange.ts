import { FileChangeAction, ParsedFileChange } from '../types/message.js';

export type { FileChangeAction, ParsedFileChange } from '../types/message.js';

/** `server_write_file`'s result: "[OK] Wrote <path> on <machine> (<n> bytes)." */
const REMOTE_WRITE = /^\[OK\] Wrote (\/\S+) on (.+?) \(\d+ bytes\)/;

export function parseFileChange(content: string): ParsedFileChange {
  let filePath = 'unknown file';
  // A file on a remote machine: its path is the machine's, so it must never be opened as a local file.
  const remote = REMOTE_WRITE.exec(content);
  const machine = remote?.[2];

  for (const pattern of [
    REMOTE_WRITE,
    /^\[OK\] (?:Applied proposal|Undid shell edits) [\w-]+: ([^\r\n]+)/,
    /\[OK\] (?:Edited|Wrote) ([^\s(]+)/,
    /for ([^\s]+):/,
    /\+\+\+ b\/([^\s]+)/,
    /--- a\/([^\s]+)/
  ]) {
    const m = pattern.exec(content);
    if (m) {
      filePath = m[1].trim();
      break;
    }
  }

  filePath = filePath.replace(/\\/g, '/');

  let diffBody = content;
  const fenceStart = diffBody.indexOf('```diff');
  if (fenceStart !== -1) {
    const start = fenceStart + 7;
    const end = diffBody.indexOf('\n```', start);
    if (end !== -1) {
      diffBody = diffBody.substring(start, end).trim();
    }
  } else {
    const normalFenceStart = diffBody.indexOf('```');
    if (normalFenceStart !== -1) {
      const start = normalFenceStart + 3;
      const end = diffBody.indexOf('\n```', start);
      if (end !== -1) {
        diffBody = diffBody.substring(start, end).trim();
      }
    }
  }

  const lines = diffBody.split(/\r?\n/);
  const hasDiffStructure = lines.some((line) =>
    line.startsWith('@@')
    || (line.startsWith('+') && !line.startsWith('+++'))
    || (line.startsWith('-') && !line.startsWith('---'))
  );

  let action: FileChangeAction = 'Edit';
  const hasPlus = lines.some((l) => l.startsWith('+') && !l.startsWith('+++'));
  const hasMinus = lines.some((l) => l.startsWith('-') && !l.startsWith('---'));
  if (hasPlus && !hasMinus) action = 'Add';
  if (hasMinus && !hasPlus) action = 'Delete';

  return { filePath, action, diffBody, hasDiffStructure, ...(machine ? { machine } : {}) };
}

export function formatNiceFileChange(content: string): string {
  const { filePath, action, diffBody, hasDiffStructure } = parseFileChange(content);
  const lines = diffBody.split(/\r?\n/);
  const formattedLines: string[] = [];
  let oldLineNo = 1;
  let newLineNo = 1;
  let structured = hasDiffStructure;

  for (const line of lines) {
    const hunkMatch = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunkMatch) {
      oldLineNo = parseInt(hunkMatch[1], 10);
      newLineNo = parseInt(hunkMatch[2], 10);
      structured = true;
      continue;
    }

    if (line.startsWith('---') || line.startsWith('+++')) {
      structured = true;
      continue;
    }

    if (line.startsWith('-')) {
      structured = true;
      const numStr = `  ${oldLineNo.toString().padEnd(6)}  `;
      formattedLines.push(`[red]${numStr}${line.slice(1)}[/red]`);
      oldLineNo++;
    } else if (line.startsWith('+')) {
      structured = true;
      const numStr = `  ${newLineNo.toString().padEnd(6)}  `;
      formattedLines.push(`[green]${numStr}${line.slice(1)}[/green]`);
      newLineNo++;
    } else {
      const codeContent = line.startsWith(' ') ? line.slice(1) : line;
      if (structured) {
        const numStr = `  ${oldLineNo.toString().padEnd(6)}  `;
        formattedLines.push(`[dim]${numStr}${codeContent}[/dim]`);
      } else {
        formattedLines.push(codeContent);
      }
      oldLineNo++;
      newLineNo++;
    }
  }

  if (!structured || formattedLines.length === 0) {
    return `[yellow]=== Edit ${filePath} ===[/yellow]\n[dim]${diffBody || '(no details)'}[/dim]\n`;
  }

  const actionColor = action === 'Add' ? 'green' : action === 'Delete' ? 'red' : 'yellow';

  return (
    `\n◆ [bold][${actionColor}]${action}[/${actionColor}] [yellow]${filePath}[/yellow][/bold]\n\n` +
    formattedLines.join('\n') +
    `\n      [dim]▼[/dim]\n`
  );
}