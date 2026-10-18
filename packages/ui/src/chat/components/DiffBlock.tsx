import type { FileChangeAction } from '@flexcrew/client/types/message.js';
import { useChatHost } from '../contexts/ChatHostContext.js';
import { ChevronDown, FileCode } from 'lucide-react';
import { useDisclosure } from '../hooks/useDisclosure.js';

interface DiffLine {
  type: 'add' | 'remove' | 'context' | 'hunk' | 'header';
  text: string;
  oldNo?: number;
  newNo?: number;
}

function parseDiffLines(diffBody: string): { lines: DiffLine[]; additions: number; deletions: number } {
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

/** Past-tense verb shown in the collapsed summary line. */
const actionVerb: Record<FileChangeAction, string> = { Edit: 'Edited', Add: 'Added', Delete: 'Deleted' };

interface DiffBlockProps {
  filePath: string;
  action: FileChangeAction;
  diffBody: string;
  /** The saved machine a server tool changed the file on. Such a file is not on this computer, so it has no Open button. */
  machine?: string;
}

export function DiffBlock({ filePath, action, diffBody, machine }: DiffBlockProps) {
  const { lines, additions, deletions } = parseDiffLines(diffBody);
  const { openFile } = useChatHost();
  const { open, toggle } = useDisclosure(false);

  const isDeleted = action === 'Delete' || filePath === '/dev/null';

  const handleOpenViewer = () => {
    if (!isDeleted && !machine && filePath) {
      openFile?.(filePath);
    }
  };

  return (
    <div className="diff-block">
      <div className={`diff-block-header flex items-center justify-between gap-2 ${open ? 'border-b border-white/[0.06]' : ''}`}>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          title={open ? 'Hide changes' : 'Show changes'}
          className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left"
        >
          <span className="shrink-0 text-xs text-subtle">{actionVerb[action]}</span>
          <span className={`diff-block-path ${isDeleted ? 'line-through opacity-70' : ''}`}>{filePath}</span>
          {machine && <span className="min-w-0 truncate text-xs text-subtle" title={`On ${machine}`}>on {machine}</span>}
          <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px] font-semibold">
            {additions > 0 && <span className="text-emerald-400" title={`${additions} additions`}>+{additions}</span>}
            {deletions > 0 && <span className="text-rose-400" title={`${deletions} deletions`}>−{deletions}</span>}
          </span>
          <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-subtle opacity-0 transition group-hover:opacity-100 ${open ? 'rotate-180 opacity-100' : ''}`} />
        </button>
        {!isDeleted && !machine && openFile && (
          <button
            type="button"
            onClick={handleOpenViewer}
            title={`View ${filePath} in built-in editor`}
            aria-label={`View ${filePath} in built-in editor`}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-0.5 text-[11px] text-subtle transition hover:bg-white/[0.08] hover:text-white"
          >
            <FileCode size={12} />
            <span>Open</span>
          </button>
        )}
      </div>

      {open && <div className="diff-block-body">
        {lines.map((line, i) => {
          if (line.type === 'hunk') {
            return (
              <div key={i} className="diff-line-hunk">
                {line.text}
              </div>
            );
          }
          if (line.type === 'header') {
            return (
              <div key={i} className="diff-line-meta">
                {line.text}
              </div>
            );
          }

          const rowClass =
            line.type === 'add'
              ? 'diff-line diff-line-add'
              : line.type === 'remove'
                ? 'diff-line diff-line-remove'
                : 'diff-line diff-line-context';

          return (
            <div key={i} className={rowClass}>
              <span className="diff-line-no">
                {line.type === 'add' ? line.newNo : line.oldNo ?? ''}
              </span>
              <span className="diff-line-sign">
                {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
              </span>
              <span className="diff-line-text">{line.text}</span>
            </div>
          );
        })}
      </div>}
    </div>
  );
}
