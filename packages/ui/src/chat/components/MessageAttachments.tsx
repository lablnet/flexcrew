import { useEffect, useState } from 'react';
import { FileText, Folder, Image as ImageIcon, X, ZoomIn } from 'lucide-react';
import type { MessageAttachment } from '@flexcrew/client/types/chat.js';
import { formatAttachmentSize } from '@flexcrew/client/utils/attachments.js';
import { useChatHost } from '../contexts/ChatHostContext.js';

interface MessageAttachmentsProps {
  attachments: MessageAttachment[];
}

function AttachmentThumb({
  att,
  onImageClick,
}: {
  att: MessageAttachment;
  onImageClick?: (url: string, name: string) => void;
}) {
  const { readAttachmentPreview } = useChatHost();
  const [storedPreview, setPreview] = useState<string | null>(null);
  const preview = att.previewDataUrl ?? storedPreview;

  useEffect(() => {
    if (att.kind !== 'image' || !att.storedPath || att.previewDataUrl || !readAttachmentPreview) return;
    let cancelled = false;
    void readAttachmentPreview(att.storedPath).then((dataUrl) => {
      if (!cancelled && dataUrl) setPreview(dataUrl);
    });
    return () => { cancelled = true; };
  }, [att.storedPath, att.kind, att.previewDataUrl, readAttachmentPreview]);

  if (preview) {
    return (
      <div
        className="group relative h-20 w-20 cursor-pointer overflow-hidden rounded-lg border border-white/[0.08]"
        onClick={() => onImageClick?.(preview, att.name)}
        role="button"
        tabIndex={0}
        title="Click to view full image"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onImageClick?.(preview, att.name);
          }
        }}
      >
        <img
          src={preview}
          alt={att.name}
          className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
        />
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
          <ZoomIn className="h-5 w-5 text-white" />
        </div>
      </div>
    );
  }

  const Icon = att.kind === 'directory' ? Folder : att.kind === 'image' ? ImageIcon : FileText;
  return (
    <div className="h-20 w-20 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-subtle">
      <Icon className="h-6 w-6" />
    </div>
  );
}

/** Text/document attachments open in the host's editor, using the file's original location when known. */
function editorPathFor(att: MessageAttachment): string | null {
  if (att.kind !== 'file') return null;
  return att.sourcePath ?? att.storedPath ?? null;
}

export function MessageAttachments({ attachments }: MessageAttachmentsProps) {
  const { openFile } = useChatHost();
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);

  if (!attachments.length) return null;

  return (
    <>
      <div className="mt-2 flex flex-wrap gap-2">
        {attachments.map((att) => {
          const editorPath = openFile ? editorPathFor(att) : null;
          return (
          <div
            key={att.id}
            role={editorPath ? 'button' : undefined}
            tabIndex={editorPath ? 0 : undefined}
            title={editorPath ? `Open ${att.name} in the editor` : undefined}
            onClick={editorPath ? () => openFile?.(editorPath) : undefined}
            onKeyDown={editorPath ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openFile?.(editorPath);
              }
            } : undefined}
            className={`flex flex-col gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] p-2 max-w-[140px]${editorPath ? ' cursor-pointer transition hover:border-brand/50 hover:bg-white/[0.06]' : ''}`}
          >
            <AttachmentThumb
              att={att}
              onImageClick={(url, name) => setLightboxImage({ url, name })}
            />
            <p className="text-2xs font-medium text-white truncate m-0" title={att.name}>
              {att.name}
            </p>
            {att.size ? (
              <p className="text-3xs text-muted-foreground m-0">{formatAttachmentSize(att.size)}</p>
            ) : null}
          </div>
          );
        })}
      </div>

      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-[90vw] overflow-hidden rounded-xl border border-white/10 bg-surface-sidebar shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-2.5 bg-white/[0.02]">
              <span className="text-xs font-medium text-white/90 truncate max-w-[400px]">
                {lightboxImage.name}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="rounded-lg p-1 text-white/60 hover:bg-white/[0.08] hover:text-white transition cursor-pointer border-0 bg-transparent"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center justify-center overflow-auto p-2 bg-surface-code">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.name}
                className="max-h-[80vh] max-w-full rounded object-contain shadow-lg"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
