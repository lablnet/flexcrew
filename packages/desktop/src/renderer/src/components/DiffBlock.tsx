import { cn } from '../lib/cn.js';
import type { FileChangeAction } from '@agentbuild/client/utils/formatFileChange.js';

interface DiffLine {
  type: 'add' | 'remove' | 'context' | 'hunk' | 'header';
  text: string;
  oldNo?: number;
  newNo?: number;
}

function parseDiffLines(diffBody: string): DiffLine[] {
  const out: DiffLine[] = [];
  let oldLineNo = 1;
  let newLineNo = 1;

  for (const raw of diffBody.split(/\r?\n/)) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(raw);
    if (hunk) {
      oldLineNo = parseInt(hunk[1], 10);
      newLineNo = parseInt(hunk[2], 10);
      out.push({ type: 'hunk', text: raw });
      continue;
    }

    if (raw.startsWith('---') || raw.startsWith('+++')) {
      out.push({ type: 'header', text: raw });
      continue;
    }

    if (raw.startsWith('-')) {
      out.push({ type: 'remove', text: raw.slice(1), oldNo: oldLineNo });
      oldLineNo++;
      continue;
    }

    if (raw.startsWith('+')) {
      out.push({ type: 'add', text: raw.slice(1), newNo: newLineNo });
      newLineNo++;
      continue;
    }

    const text = raw.startsWith(' ') ? raw.slice(1) : raw;
    out.push({ type: 'context', text, oldNo: oldLineNo, newNo: newLineNo });
    oldLineNo++;
    newLineNo++;
  }

  return out;
}

const actionStyles: Record<FileChangeAction, string> = {
  Edit: 'bg-amber-500/15 text-amber-300 ring-amber-500/25',
  Add: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/25',
  Delete: 'bg-red-500/15 text-red-300 ring-red-500/25',
};

interface DiffBlockProps {
  filePath: string;
  action: FileChangeAction;
  diffBody: string;
}

export function DiffBlock({ filePath, action, diffBody }: DiffBlockProps) {
  const lines = parseDiffLines(diffBody);

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-white/[0.08] bg-surface-950 ring-1 ring-white/[0.04]">
      <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2">
        <span className={cn('rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1', actionStyles[action])}>
          {action}
        </span>
        <span className="truncate font-mono text-xs text-white/80">{filePath}</span>
      </div>
      <div className="overflow-x-auto p-1 font-mono text-[12px] leading-5">
        {lines.map((line, i) => {
          if (line.type === 'hunk') {
            return (
              <div key={i} className="px-2 py-0.5 text-accent-300/80">
                {line.text}
              </div>
            );
          }
          if (line.type === 'header') {
            return (
              <div key={i} className="px-2 py-0.5 text-muted">
                {line.text}
              </div>
            );
          }

          const bg =
            line.type === 'add'
              ? 'bg-emerald-500/10'
              : line.type === 'remove'
                ? 'bg-red-500/10'
                : 'bg-transparent';
          const text =
            line.type === 'add'
              ? 'text-emerald-200'
              : line.type === 'remove'
                ? 'text-red-300'
                : 'text-white/55';

          return (
            <div key={i} className={cn('flex px-2 py-px', bg)}>
              <span className="w-10 shrink-0 select-none text-right text-[10px] text-muted/60">
                {line.type === 'add' ? line.newNo : line.oldNo ?? ''}
              </span>
              <span className="mx-2 w-3 shrink-0 select-none text-center text-muted/50">
                {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
              </span>
              <span className={cn('min-w-0 flex-1 whitespace-pre', text)}>{line.text}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}