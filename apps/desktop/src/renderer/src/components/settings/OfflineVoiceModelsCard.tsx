import {
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { Button, cn } from '@lablnet/ui';
import {
  formatByteSize,
  type OfflineModelsSnapshot,
  type OfflineVoiceModelId,
} from '@flexcrew/core/services/voice/offlineModels.js';

interface OfflineVoiceModelsCardProps {
  snapshot: OfflineModelsSnapshot | null;
  selectedOfflineStt: 'whisper-tiny' | 'whisper-base';
  disabled?: boolean;
  onSelectOfflineStt: (id: 'whisper-tiny' | 'whisper-base') => void;
  onDownload: (id: OfflineVoiceModelId) => void;
  onCancel: (id: OfflineVoiceModelId) => void;
  onDelete: (id: OfflineVoiceModelId) => void;
  onOpenFolder: () => void;
  onOpenSourceUrl: (url: string) => void;
}

/**
 * Transparent on-demand downloader for free offline ONNX voice models (Whisper STT & Kokoro TTS).
 * Explicitly shows the user WHAT is downloaded, WHERE it comes from (public Hugging Face repo + license),
 * and WHERE it is stored on disk (`~/.flexcrew/models/voice/`).
 */
export function OfflineVoiceModelsCard({
  snapshot,
  selectedOfflineStt,
  disabled,
  onSelectOfflineStt,
  onDownload,
  onCancel,
  onDelete,
  onOpenFolder,
  onOpenSourceUrl,
}: OfflineVoiceModelsCardProps) {
  if (!snapshot) return null;

  const anyDownloading = snapshot.models.some(
    (m) => m.status === 'downloading' || m.status === 'loading'
  );

  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] divide-y divide-white/[0.06]">
      <div className="p-5 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-brand-lighter" />
            <div>
              <h3 className="m-0 text-sm font-semibold text-white">
                Offline AI Voice Models (Free · No API Key)
              </h3>
              <p className="mt-1 mb-0 text-xs leading-relaxed text-muted-foreground">
                Runs locally inside an isolated background ONNX worker on macOS, Windows, and Linux.
                Models download once from public Hugging Face repositories—no account, no API key, and no cloud audio upload after download.
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={onOpenFolder}>
            <FolderOpen className="mr-1.5 h-3.5 w-3.5" />
            Open folder
          </Button>
        </div>

        {/* Explicit local destination path */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.06] bg-surface-input px-3 py-2 text-[11px]">
          <span className="font-medium text-subtle">Saves to:</span>
          <code className="truncate font-mono text-white">{snapshot.cacheRootDir}</code>
        </div>
      </div>

      <div className="divide-y divide-white/[0.06]">
        {snapshot.models.map((item) => {
          const { spec } = item;
          const busy = item.status === 'downloading' || item.status === 'loading';
          const pct = item.percent ?? 0;
          const isStt = spec.kind === 'stt';
          const isActiveStt = isStt && selectedOfflineStt === spec.id;

          return (
            <div key={spec.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-white">{spec.name}</span>
                    <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-subtle">
                      {spec.estimatedSizeLabel} · {spec.license}
                    </span>
                    {item.installed && !busy && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Ready ({formatByteSize(item.installedBytes)})
                      </span>
                    )}
                  </div>

                  {/* Clear plain-English explanation of WHAT is downloaded */}
                  <p className="m-0 text-xs leading-relaxed text-muted-foreground">
                    {spec.whatItDownloads}
                  </p>

                  {/* Explicit Source URL + exact subfolder */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-subtle">
                    <button
                      type="button"
                      onClick={() => onOpenSourceUrl(spec.sourceUrl)}
                      className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[11px] text-brand-lighter hover:text-brand-lightest cursor-pointer"
                    >
                      <span>Source: huggingface.co/{spec.repoId}</span>
                      <ExternalLink className="h-3 w-3" />
                    </button>
                    <span className="truncate font-mono text-[10px] text-subtle-dim">
                      Folder: {item.installDir}
                    </span>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex shrink-0 items-center gap-2">
                  {busy ? (
                    <Button variant="secondary" size="sm" onClick={() => onCancel(spec.id)}>
                      <X className="mr-1.5 h-3.5 w-3.5" />
                      Cancel
                    </Button>
                  ) : item.installed ? (
                    <>
                      {isStt && (
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => onSelectOfflineStt(spec.id as 'whisper-tiny' | 'whisper-base')}
                          className={cn(
                            'rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition',
                            isActiveStt
                              ? 'border-brand bg-brand/15 text-brand-lightest'
                              : 'border-white/10 bg-white/[0.04] text-subtle hover:text-white'
                          )}
                        >
                          {isActiveStt ? 'Active Whisper' : 'Use this model'}
                        </button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={disabled || anyDownloading}
                        onClick={() => onDelete(spec.id)}
                        title="Delete downloaded model files to free disk space"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-300" />
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={disabled || anyDownloading}
                      onClick={() => onDownload(spec.id)}
                    >
                      <Download className="mr-1.5 h-3.5 w-3.5" />
                      Download ({spec.estimatedSizeLabel})
                    </Button>
                  )}
                </div>
              </div>

              {/* Live progress bar with exact filename and byte counts */}
              {busy && (
                <div className="space-y-1.5 rounded-xl border border-brand/25 bg-brand/5 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 min-w-0 text-white">
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand-lighter" />
                      <span className="truncate">
                        {item.status === 'loading'
                          ? 'Initializing ONNX runtime…'
                          : item.currentFile
                            ? `Downloading ${item.currentFile}`
                            : `Fetching from huggingface.co/${spec.repoId}…`}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-brand-lightest">
                      {item.loadedBytes && item.totalBytes
                        ? `${formatByteSize(item.loadedBytes)} / ${formatByteSize(item.totalBytes)} (${pct}%)`
                        : `${pct}%`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-brand transition-all duration-150"
                      style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
                    />
                  </div>
                </div>
              )}

              {item.status === 'error' && item.error && (
                <p role="alert" className="m-0 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  Download error: {item.error}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
