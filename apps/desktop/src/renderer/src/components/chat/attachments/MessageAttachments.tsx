import { useEffect, useState } from 'react';
import { FileText, Folder, Image as ImageIcon } from 'lucide-react';
import type { MessageAttachment } from '../../../../../shared/types.js';
import { formatAttachmentSize } from '@agentbuild/client/utils/attachments.js';

interface MessageAttachmentsProps {
  attachments: MessageAttachment[];
}

function AttachmentThumb({ att }: { att: MessageAttachment }) {
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (att.kind !== 'image') return;
    let cancelled = false;
    void window.agentApi.readAttachmentPreview(att.storedPath).then((result) => {
      if (!cancelled && result.dataUrl) setPreview(result.dataUrl);
    });
    return () => { cancelled = true; };
  }, [att.storedPath, att.kind]);

  if (preview) {
    return (
      <img
        src={preview}
        alt={att.name}
        className="h-20 w-20 rounded-lg object-cover border border-white/[0.08]"
      />
    );
  }

  const Icon = att.kind === 'directory' ? Folder : att.kind === 'image' ? ImageIcon : FileText;
  return (
    <div className="h-20 w-20 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-[#8b8b9a]">
      <Icon className="h-6 w-6" />
    </div>
  );
}

export function MessageAttachments({ attachments }: MessageAttachmentsProps) {
  if (!attachments.length) return null;

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {attachments.map((att) => (
        <div
          key={att.id}
          className="flex flex-col gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] p-2 max-w-[140px]"
        >
          <AttachmentThumb att={att} />
          <p className="text-[10px] font-medium text-white truncate m-0" title={att.name}>
            {att.name}
          </p>
          {att.size ? (
            <p className="text-[9px] text-muted-foreground m-0">{formatAttachmentSize(att.size)}</p>
          ) : null}
        </div>
      ))}
    </div>
  );
}