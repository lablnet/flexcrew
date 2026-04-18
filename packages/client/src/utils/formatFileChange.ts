export function formatNiceFileChange(content: string): string {
  let filePath = 'unknown file';

  for (const pattern of [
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
    const end = diffBody.indexOf('```', start);
    if (end !== -1) {
      diffBody = diffBody.substring(start, end).trim();
    }
  } else {
    const normalFenceStart = diffBody.indexOf('```');
    if (normalFenceStart !== -1) {
      const start = normalFenceStart + 3;
      const end = diffBody.indexOf('```', start);
      if (end !== -1) {
        diffBody = diffBody.substring(start, end).trim();
      }
    }
  }

  const lines = diffBody.split(/\r?\n/);
  const formattedLines: string[] = [];
  let oldLineNo = 1;
  let newLineNo = 1;
  let hasDiffStructure = false;

  for (const line of lines) {
    const hunkMatch = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunkMatch) {
      oldLineNo = parseInt(hunkMatch[1], 10);
      newLineNo = parseInt(hunkMatch[2], 10);
      hasDiffStructure = true;
      continue;
    }

    if (line.startsWith('---') || line.startsWith('+++')) {
      hasDiffStructure = true;
      continue;
    }

    if (line.startsWith('-')) {
      hasDiffStructure = true;
      const numStr = `  ${oldLineNo.toString().padEnd(6)}  `;
      formattedLines.push(`[red]${numStr}${line.slice(1)}[/red]`);
      oldLineNo++;
    } else if (line.startsWith('+')) {
      hasDiffStructure = true;
      const numStr = `  ${newLineNo.toString().padEnd(6)}  `;
      formattedLines.push(`[green]${numStr}${line.slice(1)}[/green]`);
      newLineNo++;
    } else {
      const codeContent = line.startsWith(' ') ? line.slice(1) : line;
      if (hasDiffStructure) {
        const numStr = `  ${oldLineNo.toString().padEnd(6)}  `;
        formattedLines.push(`[dim]${numStr}${codeContent}[/dim]`);
      } else {
        formattedLines.push(codeContent);
      }
      oldLineNo++;
      newLineNo++;
    }
  }

  if (!hasDiffStructure || formattedLines.length === 0) {
    return `[yellow]=== Edit ${filePath} ===[/yellow]\n[dim]${diffBody || '(no details)'}[/dim]\n`;
  }

  let action = 'Edit';
  const hasPlus = lines.some(l => l.startsWith('+') && !l.startsWith('+++'));
  const hasMinus = lines.some(l => l.startsWith('-') && !l.startsWith('---'));
  if (hasPlus && !hasMinus) action = 'Add';
  if (hasMinus && !hasPlus) action = 'Delete';

  const actionColor = action === 'Add' ? 'green' : action === 'Delete' ? 'red' : 'yellow';

  return (
    `\n◆ [bold][${actionColor}]${action}[/${actionColor}] [yellow]${filePath}[/yellow][/bold]\n\n` +
    formattedLines.join('\n') +
    `\n      [dim]▼[/dim]\n`
  );
}