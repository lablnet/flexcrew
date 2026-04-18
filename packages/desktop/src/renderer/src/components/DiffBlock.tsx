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
  const lines = parseDiffLines(diffBody);

  return (
    <div className="diff-block">
      <div className="diff-block-header">
        <span className={actionBadgeClass[action]}>{action}</span>
        <span className="diff-block-path">{filePath}</span>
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