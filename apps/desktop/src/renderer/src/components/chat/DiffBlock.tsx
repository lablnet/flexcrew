import type { FileChangeAction } from '@flexcrew/client/types/message.js';
import { useFileViewer } from '../../contexts/FileViewerContext.js';
import { FileCode } from 'lucide-react';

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

const actionBadgeClass: Record<FileChangeAction, string> = {
  Edit: 'diff-badge diff-badge-edit',
  Add: 'diff-badge diff-badge-add',
  Delete: 'diff-badge diff-badge-delete',
};

interface DiffBlockProps {
  filePath: string;
  action: FileChangeAction;
  diffBody: string;
}

export function DiffBlock({ filePath, action, diffBody }: DiffBlockProps) {
  const { lines, additions, deletions } = parseDiffLines(diffBody);
  const { openFile } = useFileViewer();

  const isDeleted = action === 'Delete' || filePath === '/dev/null';

  const handleOpenViewer = () => {
    if (!isDeleted && filePath) {
      openFile(filePath);
    }
  };

  return (
    <div className="diff-block">
      <div className="diff-block-header group/diff flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={actionBadgeClass[action]}>{action}</span>

          <button
            type="button"
            onClick={handleOpenViewer}
            disabled={isDeleted}
            title={isDeleted ? 'File was deleted' : `Open ${filePath} in Monaco editor`}
            className="group/path inline-flex items-center gap-1.5 truncate border-0 bg-transparent p-0 text-left cursor-pointer disabled:cursor-default"
          >
            <span
              className={`diff-block-path transition ${
                isDeleted
                  ? 'line-through opacity-70'
                  : 'group-hover/path:text-white group-hover/path:underline'
              }`}
            >
              {filePath}
            </span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Additions & Deletions Counter */}
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold">
            {additions > 0 && (
              <span className="text-emerald-400" title={`${additions} additions`}>
                +{additions}
              </span>
            )}
            {deletions > 0 && (
              <span className="text-rose-400" title={`${deletions} deletions`}>
                -{deletions}
              </span>
            )}
            {additions === 0 && deletions === 0 && (
              <span className="text-subtle text-[10px]">0</span>
            )}
          </div>

          {!isDeleted && (
            <button
              type="button"
              onClick={handleOpenViewer}
              title={`View ${filePath} in built-in editor`}
              aria-label={`View ${filePath} in built-in editor`}
              className="inline-flex items-center gap-1 rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[11px] text-subtle transition hover:bg-white/[0.09] hover:text-white cursor-pointer"
            >
              <FileCode size={12} />
              <span>View</span>
            </button>
          )}
        </div>
      </div>

      <div className="diff-block-body">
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
      </div>
    </div>
  );
}