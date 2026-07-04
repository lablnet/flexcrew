import { ChevronDown, ChevronRight, File, Folder, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@flexcrew/ui';
import { formatBytes, type TreeNode } from '../../lib/files.js';

interface FileTreeProps {
  nodes: TreeNode[];
  selected: string | null;
  onSelect: (path: string) => void;
  onDelete: (path: string) => void;
}

function Node({ node, depth, selected, onSelect, onDelete }: { node: TreeNode; depth: number } & Omit<FileTreeProps, 'nodes'>) {
  const [open, setOpen] = useState(true);
  const indent = { paddingLeft: `${depth * 12 + 8}px` };

  if (node.isDirectory) {
    return (
      <li>
        <button type="button" onClick={() => setOpen(!open)} style={indent} className="flex w-full cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent py-1 pr-2 text-left text-xs text-subtle-light hover:bg-white/[0.05]">
          {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          <Folder className="h-3.5 w-3.5" /> {node.name}
        </button>
        {open && <ul className="m-0 list-none p-0">{node.children.map((child) => <Node key={child.path} node={child} depth={depth + 1} selected={selected} onSelect={onSelect} onDelete={onDelete} />)}</ul>}
      </li>
    );
  }
  return (
    <li className="group flex items-center">
      <button type="button" onClick={() => onSelect(node.path)} style={indent} aria-current={selected === node.path ? 'true' : undefined}
        className={cn('flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md border-0 py-1 pr-2 text-left text-xs', selected === node.path ? 'bg-white/[0.08] text-white' : 'bg-transparent text-subtle-light hover:bg-white/[0.05]')}>
        <File className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{node.name}</span>
        <span className="ml-auto shrink-0 text-3xs text-subtle-dim">{formatBytes(node.size)}</span>
      </button>
      <button type="button" aria-label={`Delete ${node.path}`} onClick={() => onDelete(node.path)} className="mr-1 cursor-pointer rounded border-0 bg-transparent p-1 text-subtle opacity-0 hover:text-red-400 focus:opacity-100 group-hover:opacity-100">
        <Trash2 className="h-3 w-3" />
      </button>
    </li>
  );
}

export function FileTree({ nodes, selected, onSelect, onDelete }: FileTreeProps) {
  if (!nodes.length) return <p className="m-0 px-3 py-4 text-xs text-subtle">No files yet. Create one, or ask the agent to.</p>;
  return <ul aria-label="Files" className="m-0 list-none p-1">{nodes.map((node) => <Node key={node.path} node={node} depth={0} selected={selected} onSelect={onSelect} onDelete={onDelete} />)}</ul>;
}
