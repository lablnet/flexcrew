/** The absolute path of a project file, which is what the file pane opens. */
export function absolutePath(root: string, path: string): string {
  const separator = root.includes('\\') && !root.includes('/') ? '\\' : '/';
  return `${root.replace(/[\\/]+$/, '')}${separator}${path.replace(/\//g, separator)}`;
}
