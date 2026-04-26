export function fileBadge(type: string): string {
  if (type === 'folder' || type === 'dir') return 'dir';
  if (type === 'pdf') return 'pdf';
  return type.slice(0, 3) || 'file';
}

export function folderName(path: string): string {
  const parts = path.split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}