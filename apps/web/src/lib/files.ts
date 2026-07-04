import type { WorkspaceFile } from './types.js';

export interface TreeNode {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  children: TreeNode[];
}

/** Turns a flat file listing into a sorted tree (folders first, then files, each alphabetical). */
export function buildFileTree(files: readonly WorkspaceFile[]): TreeNode[] {
  const root: TreeNode = { name: '', path: '', isDirectory: true, size: 0, children: [] };
  for (const file of files) {
    let node = root;
    const parts = file.path.split('/');
    parts.forEach((part, index) => {
      const path = parts.slice(0, index + 1).join('/');
      const isLeaf = index === parts.length - 1;
      let child = node.children.find((candidate) => candidate.name === part);
      if (!child) {
        child = { name: part, path, isDirectory: !isLeaf, size: isLeaf ? file.size : 0, children: [] };
        node.children.push(child);
      }
      node = child;
    });
  }
  const sort = (nodes: TreeNode[]): void => {
    nodes.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));
    nodes.forEach((node) => sort(node.children));
  };
  sort(root.children);
  return root.children;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
