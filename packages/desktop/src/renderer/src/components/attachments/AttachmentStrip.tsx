import { X, FileText, Image as ImageIcon, Folder } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { PendingAttachment } from '@agentbuild/client/hooks/usePendingAttachments.js';
import { formatAttachmentSize } from '@agentbuild/client/utils/attachments.js';

interface AttachmentStripProps {
  attachments: PendingAttachment[];
  onRemove: (id: string) => void;
  className?: string;
}

function AttachmentIcon({ att }: { att: PendingAttachment }) {
  if (att.kind === 'directory') return <Folder className="h-3.5 w-3.5 shrink-0" />;
  if (att.kind === 'image') return <ImageIcon className="h-3.5 w-3.5 shrink-0" />;
  return <FileText className="h-3.5 w-3.5 shrink-0" />;
}

export function AttachmentStrip({ attachments, onRemove, className }: AttachmentStripProps) {
  if (attachments.length === 0) return null;

  return (
    <div className={cn('flex flex-wrap gap-2 mb-2', className)}>
      {attachments.map((att) => (
        <div
          key={att.id}
          className="group relative flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1.5 text-xs text-[#d1d1d6] max-w-[200px]"
        >
          {att.previewUrl && att.kind === 'image' ? (
            <img
              src={att.previewUrl}
              alt={att.name}
              className="h-8 w-8 rounded object-cover shrink-0"
            />
          ) : (
            <div className="h-8 w-8 rounded bg-white/[0.06] flex items-center justify-center shrink-0 text-[#8b8b9a]">
              <AttachmentIcon att={att} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-white m-0">{att.name}</p>
            {att.size ? (
              <p className="text-[10px] text-muted-foreground m-0">{formatAttachmentSize(att.size)}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => onRemove(att.id)}
            className="shrink-0 h-5 w-5 rounded-full flex items-center justify-center bg-white/[0.06] hover:bg-red-500/20 hover:text-red-400 border-0 cursor-pointer text-[#8b8b9a] transition"
            title="Remove attachment"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}
    </div>
  );
}