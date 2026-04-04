import { createPatch } from 'diff';

export function unifiedDiff(
  oldStr: string,
  newStr: string,
  fromFile: string = 'before',
  toFile: string = 'after',
  contextLines: number = 3
): string {
  // createPatch(fileName, oldStr, newStr, oldHeader, newHeader, options)
  const patch = createPatch(fromFile, oldStr, newStr, fromFile, toFile, { context: contextLines });
  
  // Clean up index line that the npm diff package adds by default
  const lines = patch.split('\n');
  const cleanedLines = lines.filter(line => !line.startsWith('Index:') && !line.startsWith('==='));
  
  return cleanedLines.join('\n');
}

export function previewEdit(oldContent: string, newContent: string, filePath: string): string {
  if (oldContent === newContent) {
    return '[no changes]';
  }
  return unifiedDiff(oldContent, newContent, `a/${filePath}`, `b/${filePath}`);
}
