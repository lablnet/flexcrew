/**
 * Artifact and deliverable preview pane.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
import { EmptyState } from '../ui/EmptyState.js';
import {
  X,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  ArrowLeft,
  Copy,
  Check,
  FileSpreadsheet,
  FileCode,
  Loader2,
  FolderOpen,
  Presentation,
} from 'lucide-react';
import type { DeliverableFile } from '../../../../shared/types/chat.js';
import { useArtifactViewer, detectArtifactKind } from '../../hooks/useArtifactViewer.js';
import { MarkdownContent } from './MarkdownContent.js';

export interface ArtifactPreviewPaneProps {
  artifactUrl: string | null;
  deliverables?: DeliverableFile[];
  onSelectArtifact?: (path: string | null) => void;
  onClose: () => void;
}

function getBadgeColor(kind: string): string {
  switch (kind) {
    case 'docx':
      return 'bg-blue-500/20 text-blue-400 border-blue-500/30';
    case 'pptx':
      return 'bg-amber-500/20 text-amber-400 border-amber-500/30';
    case 'xlsx':
      return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
    case 'pdf':
      return 'bg-rose-500/20 text-rose-400 border-rose-500/30';
    case 'markdown':
      return 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30';
    case 'image':
      return 'bg-purple-500/20 text-purple-400 border-purple-500/30';
    default:
      return 'bg-white/[0.06] text-subtle border-white/10';
  }
}

function getFileIcon(kind: string) {
  switch (kind) {
    case 'docx':
      return <FileText className="w-4 h-4 text-blue-400 shrink-0" />;
    case 'pptx':
      return <Presentation className="w-4 h-4 text-amber-400 shrink-0" />;
    case 'xlsx':
      return <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />;
    case 'pdf':
      return <FileText className="w-4 h-4 text-rose-400 shrink-0" />;
    case 'image':
      return <ImageIcon className="w-4 h-4 text-purple-400 shrink-0" />;
    case 'markdown':
      return <FileCode className="w-4 h-4 text-indigo-400 shrink-0" />;
    default:
      return <FileText className="w-4 h-4 text-subtle shrink-0" />;
  }
}

export function ArtifactPreviewPane({
  artifactUrl,
  deliverables = [],
  onSelectArtifact,
  onClose,
}: ArtifactPreviewPaneProps) {
  const {
    fileName,
    fullPath,
    fileUrl,
    content,
    pptxSlides,
    loading,
    error,
    copied,
    kind,
    copyContent,
    openExternal,
    revealInFinder,
  } = useArtifactViewer(artifactUrl);

  // When no specific artifact is selected
  if (!artifactUrl) {
    return (
      <div className="flex h-full flex-col border-l border-white/[0.06] bg-surface-elevated">
        <div className="flex shrink-0 items-center justify-between px-4 py-3">
          <h3 className="m-0 text-sm font-semibold text-white">
            Deliverables
            {deliverables.length > 0 && <span className="ml-2 font-normal text-subtle-dim">{deliverables.length}</span>}
          </h3>
          <button
            onClick={onClose}
            className="cursor-pointer rounded-md border-0 bg-transparent p-1 text-subtle transition hover:bg-white/[0.06] hover:text-white"
            title="Close preview"
            aria-label="Close preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-3">
          {deliverables.length === 0 ? (
            <EmptyState icon={FileText} title="No deliverables yet" hint="Files the agent creates will appear here." />
          ) : (
            <ul className="m-0 list-none space-y-0.5 p-0">
              {deliverables.map((item) => {
                const itemKind = detectArtifactKind(item.name);
                return (
                  <li key={item.path}>
                    <button
                      type="button"
                      onClick={() => onSelectArtifact?.(item.path)}
                      title={item.path}
                      className="group flex w-full cursor-pointer items-center gap-3 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left transition hover:bg-white/[0.06]"
                    >
                      {getFileIcon(itemKind)}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] text-white">
                          {item.name}{item.purpose === 'preview' ? ' · QA preview' : ''}
                        </span>
                        <span className="block truncate text-2xs text-subtle-dim">{item.path}</span>
                      </span>
                      <span className="shrink-0 text-3xs font-medium uppercase tracking-wide text-subtle-dim">{itemKind === 'generic' ? 'file' : itemKind}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    );
  }

  // When an artifact is selected
  return (
    <div className="flex flex-col h-full bg-surface-elevated border-l border-white/[0.06]">
      {/* Top Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.06] bg-transparent shrink-0">
        <div className="flex items-center space-x-2 truncate">
          {deliverables.length > 0 && onSelectArtifact && (
            <button
              type="button"
              onClick={() => onSelectArtifact(null)}
              className="inline-flex items-center gap-1 p-1 rounded text-subtle hover:text-white hover:bg-white/[0.06] transition cursor-pointer border-0 bg-transparent text-xs"
              title="View all deliverables"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="text-3xs font-medium text-subtle hover:text-white">
                All ({deliverables.length})
              </span>
            </button>
          )}

          {deliverables.length > 1 ? (
            <select
              value={artifactUrl || ''}
              onChange={(e) => onSelectArtifact?.(e.target.value)}
              className="bg-white/[0.06]/90 border border-white/10 text-white text-xs rounded px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-brand max-w-[160px] truncate cursor-pointer"
            >
              {deliverables.map((d) => (
                <option key={d.path} value={d.path}>
                  {d.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="flex items-center space-x-1.5 truncate">
              {getFileIcon(kind)}
              <span className="text-xs font-semibold text-white truncate" title={fileName}>
                {fileName}
              </span>
            </div>
          )}

          <span
            className={`text-3xs uppercase font-bold px-1.5 py-0.5 rounded border shrink-0 ${getBadgeColor(
              kind
            )}`}
          >
            {kind}
          </span>
        </div>

        <div className="flex items-center space-x-1 shrink-0">
          {(kind === 'markdown' || kind === 'docx') && content && (
            <button
              type="button"
              onClick={copyContent}
              className="p-1.5 rounded text-subtle hover:text-white hover:bg-white/[0.06] transition cursor-pointer border-0 bg-transparent"
              title={copied ? 'Copied to clipboard' : 'Copy markdown content'}
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={openExternal}
            className="p-1.5 rounded text-subtle hover:text-white hover:bg-white/[0.06] transition cursor-pointer border-0 bg-transparent"
            title="Open in default application"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={revealInFinder}
            className="p-1.5 rounded text-subtle hover:text-white hover:bg-white/[0.06] transition cursor-pointer border-0 bg-transparent"
            title="Reveal in Finder"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-subtle hover:text-white hover:bg-white/[0.06] transition cursor-pointer border-0 bg-transparent"
            title="Close Preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Preview Content */}
      <div className="flex-1 overflow-auto bg-surface-code/20 p-4">
        {loading ? (
          <div className="flex flex-col items-center justify-center h-full text-subtle space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-brand" />
            <p className="text-xs">Loading document...</p>
          </div>
        ) : error ? (
          <div className="p-4 rounded border border-rose-500/30 bg-rose-500/10 text-rose-300 text-xs">
            <p className="font-semibold mb-1">Failed to preview file</p>
            <p className="text-rose-400 text-2xs mb-3">{error}</p>
            <button
              type="button"
              onClick={openExternal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-rose-600/30 hover:bg-rose-600/50 text-white font-medium text-xs transition cursor-pointer border-0"
            >
              <ExternalLink className="w-3 h-3" />
              Open file externally
            </button>
          </div>
        ) : (kind === 'markdown' || kind === 'docx') && content ? (
          <div className="text-xs text-white leading-relaxed font-sans space-y-3">
            <MarkdownContent content={content} />
          </div>
        ) : kind === 'pptx' && pptxSlides.length > 0 ? (
          <div className="space-y-3">
            {pptxSlides.map((slide, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-4 shadow-sm space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-3xs uppercase tracking-wider font-semibold text-amber-400">
                    Slide {idx + 1}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-white">{slide.title}</h3>
                {slide.bullets && slide.bullets.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-xs text-subtle-light">
                    {slide.bullets.map((bullet, bIdx) => (
                      <li key={bIdx}>{bullet}</li>
                    ))}
                  </ul>
                )}
                {slide.notes && (
                  <p className="pt-2 border-t border-white/[0.06]/80 text-2xs text-subtle italic">
                    Notes: {slide.notes}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : kind === 'image' ? (
          <div className="flex items-center justify-center h-full">
            <img
              src={fileUrl}
              alt="Rendered Preview"
              className="max-w-full max-h-full object-contain rounded border border-white/[0.06] shadow"
            />
          </div>
        ) : kind === 'pdf' ? (
          <iframe
            src={fileUrl}
            title="PDF Preview"
            className="w-full h-full border-0 rounded"
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-center p-6 space-y-4">
            <div className="p-4 rounded-2xl bg-white/[0.06]/60 border border-white/10/60 text-white shadow-lg">
              {getFileIcon(kind)}
            </div>
            <div>
              <p className="text-sm font-semibold text-white">{fileName}</p>
              <p className="text-2xs font-mono text-subtle mt-1 max-w-xs truncate">
                {fullPath || artifactUrl}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={openExternal}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-brand-on text-xs font-semibold shadow transition cursor-pointer border-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open with Default App
              </button>
              <button
                type="button"
                onClick={revealInFinder}
                className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/[0.06] hover:bg-white/10 text-white text-xs font-medium border border-white/10 transition cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Reveal in Finder
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
