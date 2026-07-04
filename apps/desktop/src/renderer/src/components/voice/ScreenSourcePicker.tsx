import { useState } from 'react';
import { Monitor, AppWindow, RefreshCw } from 'lucide-react';
import { Button, cn } from '@lablnet/ui';
import type { ScreenShareSource } from '../../../../shared/types/voice.js';
import { AppDialog } from '../ui/AppDialog.js';

interface ScreenSourcePickerProps {
  open: boolean;
  loading: boolean;
  sources: ScreenShareSource[];
  onClose: () => void;
  onSelect: (source: ScreenShareSource) => void;
  onRefresh: () => void;
}

/** Explicit screen/window chooser so screen sharing is always user-initiated and scoped. */
export function ScreenSourcePicker({
  open,
  loading,
  sources,
  onClose,
  onSelect,
  onRefresh,
}: ScreenSourcePickerProps) {
  const [tab, setTab] = useState<'screen' | 'window'>('screen');
  const screens = sources.filter((s) => s.kind === 'screen');
  const windows = sources.filter((s) => s.kind === 'window');
  const list = tab === 'screen' ? screens : windows;

  return (
    <AppDialog
      open={open}
      onOpenChange={(next) => { if (!next) onClose(); }}
      title="Choose what to share"
      description="FlexCrew only streams downscaled frames from the display or window you pick while sharing is active."
      icon={Monitor}
      size="lg"
      footerStart={
        <Button variant="ghost" size="sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw className={cn('mr-1.5 h-3.5 w-3.5', loading && 'animate-spin')} />
          Refresh
        </Button>
      }
      footer={
        <Button variant="ghost" size="sm" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-1.5 rounded-xl bg-white/[0.04] p-1">
          <button
            type="button"
            onClick={() => setTab('screen')}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 rounded-lg border-0 py-1.5 text-xs font-medium cursor-pointer transition',
              tab === 'screen' ? 'bg-brand text-brand-on' : 'bg-transparent text-subtle hover:text-white'
            )}
          >
            <Monitor className="h-3.5 w-3.5" />
            Entire Screen ({screens.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('window')}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 rounded-lg border-0 py-1.5 text-xs font-medium cursor-pointer transition',
              tab === 'window' ? 'bg-brand text-brand-on' : 'bg-transparent text-subtle hover:text-white'
            )}
          >
            <AppWindow className="h-3.5 w-3.5" />
            Window ({windows.length})
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-32 animate-pulse rounded-xl bg-white/[0.05]" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <p className="py-8 text-center text-sm text-subtle">
            No {tab === 'screen' ? 'displays' : 'windows'} available. Check Screen Recording permission in System Settings.
          </p>
        ) : (
          <div className="grid max-h-[46vh] grid-cols-2 gap-3 overflow-y-auto pr-1">
            {list.map((source) => (
              <button
                key={source.id}
                type="button"
                onClick={() => onSelect(source)}
                className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-surface-input p-2 text-left transition hover:border-brand/60 hover:bg-white/[0.06] cursor-pointer"
              >
                <div className="aspect-video w-full overflow-hidden rounded-lg bg-surface-canvas">
                  <img
                    src={source.thumbnailDataUrl}
                    alt={source.name}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="mt-2 flex items-center gap-2 min-w-0">
                  {source.appIconDataUrl && (
                    <img src={source.appIconDataUrl} alt="" className="h-4 w-4 shrink-0 rounded" />
                  )}
                  <span className="truncate text-xs font-medium text-white group-hover:text-brand-lightest">
                    {source.name}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </AppDialog>
  );
}
