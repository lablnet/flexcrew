/**
 * Artifact and deliverable preview pane.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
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
      return 'bg-slate-500/20 text-slate-400 border-slate-500/30';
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
      return <FileText className="w-4 h-4 text-slate-400 shrink-0" />;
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
      <div className="flex flex-col h-full bg-slate-900 border-l border-slate-800">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950/40">
          <div className="flex items-center space-x-2">
            <FileText className="w-4 h-4 text-brand" />
            <span className="text-xs font-semibold text-slate-200">
              Deliverables ({deliverables.length})
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer border-0 bg-transparent"
            title="Close Preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {deliverables.length === 0 ? (
            <div className="flex flex-col h-full items-center justify-center text-slate-400 text-center px-4">
              <FileText className="w-12 h-12 text-slate-600 mb-2" />
              <p className="text-sm font-medium">No Artifacts Yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Generated deliverables and verified skill previews will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-2xs uppercase tracking-wider font-semibold text-slate-400 px-1 mb-2">
                Generated Files
              </p>
              {deliverables.map((item) => {
                const itemKind = detectArtifactKind(item.name);
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => onSelectArtifact?.(item.path)}
                    className="w-full flex items-center justify-between p-2.5 rounded-lg border border-slate-800 bg-slate-800/40 hover:bg-slate-800/80 hover:border-slate-700 transition text-left cursor-pointer group"
                  >
                    <div className="flex items-center space-x-2.5 truncate mr-2">
                      {getFileIcon(itemKind)}
                      <div className="truncate">
                        <p className="text-xs font-medium text-slate-200 truncate group-hover:text-white">
                          {item.name}{item.purpose === 'preview' ? ' · QA preview' : ''}
                        </p>
                        <p className="text-2xs text-slate-500 font-mono truncate">{item.path}</p>
                      </div>
                    </div>
                    <span
                      className={`text-3xs uppercase font-bold px-1.5 py-0.5 rounded border shrink-0 ${getBadgeColor(
                        itemKind
                      )}`}
                    >
                      {itemKind}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // When an artifact is selected
  return (
    <div className="flex flex-col h-full bg-slate-900 border-l border-slate-800">
      {/* Top Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 bg-slate-950/40 shrink-0">
        <div className="flex items-center space-x-2 truncate">
          {deliverables.length > 0 && onSelectArtifact && (
            <button
              type="button"
              onClick={() => onSelectArtifact(null)}
              className="inline-flex items-center gap-1 p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer border-0 bg-transparent text-xs"
              title="View all deliverables"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="text-3xs font-medium text-slate-400 hover:text-slate-200">
                All ({deliverables.length})
              </span>
            </button>
          )}

          {deliverables.length > 1 ? (
            <select
              value={artifactUrl || ''}
              onChange={(e) => onSelectArtifact?.(e.target.value)}
              className="bg-slate-800/90 border border-slate-700 text-slate-200 text-xs rounded px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-brand max-w-[160px] truncate cursor-pointer"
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
              <span className="text-xs font-semibold text-slate-200 truncate" title={fileName}>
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
              className="p-1.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer border-0 bg-transparent"
              title={copied ? 'Copied to clipboard' : 'Copy markdown content'}
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={openExternal}
            className="p-1.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer border-0 bg-transparent"
            title="Open in default application"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={revealInFinder}
            className="p-1.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer border-0 bg-transparent"
            title="Reveal in Finder"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer border-0 bg-transparent"
            title="Close Preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Preview Content */}
      <div className="flex-1 overflow-auto bg-slate-950/20 p-4">
        {loading ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 space-y-2">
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
          <div className="text-xs text-slate-200 leading-relaxed font-sans space-y-3">
            <MarkdownContent content={content} />
          </div>
        ) : kind === 'pptx' && pptxSlides.length > 0 ? (
          <div className="space-y-3">
            {pptxSlides.map((slide, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 shadow-sm space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-3xs uppercase tracking-wider font-semibold text-amber-400">
                    Slide {idx + 1}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-white">{slide.title}</h3>
                {slide.bullets && slide.bullets.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-xs text-slate-300">
                    {slide.bullets.map((bullet, bIdx) => (
                      <li key={bIdx}>{bullet}</li>
                    ))}
                  </ul>
                )}
                {slide.notes && (
                  <p className="pt-2 border-t border-slate-800/80 text-2xs text-slate-400 italic">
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
              className="max-w-full max-h-full object-contain rounded border border-slate-800 shadow"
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
            <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/60 text-slate-200 shadow-lg">
              {getFileIcon(kind)}
            </div>
            <div>
              <p className="text-sm font-semibold text-white">{fileName}</p>
              <p className="text-2xs font-mono text-slate-400 mt-1 max-w-xs truncate">
                {fullPath || artifactUrl}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={openExternal}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow transition cursor-pointer border-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open with Default App
              </button>
              <button
                type="button"
                onClick={revealInFinder}
                className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition cursor-pointer"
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
