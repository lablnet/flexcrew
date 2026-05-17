export function workspaceFolderLabel(path: string | undefined, extraCount = 0, emptyLabel = 'Choose workspace'): string {
  if (!path) return emptyLabel;
  const parts = path.split(/[/\\]/).filter(Boolean);
  const name = parts[parts.length - 1] ?? path;
  if (extraCount > 0) return `${name} +${extraCount}`;
  return name;
}
