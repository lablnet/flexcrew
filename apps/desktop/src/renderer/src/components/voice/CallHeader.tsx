import { MessageSquareText, Minimize2, Sparkles } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { RealtimeProvider, RealtimeUpgradeOffer } from '../../lib/voice/callView.js';
import { CallEngineMenu, type CallEngineMenuProps } from './CallEngineMenu.js';

/** Hardware capture state shown in the persistent LIVE indicator. */
export interface CallCaptureState {
  micMuted: boolean;
  cameraEnabled: boolean;
  screenShareEnabled: boolean;
}

export interface CallHeaderProps {
  engineMenu: CallEngineMenuProps;
  activeMode: string;
  capture: CallCaptureState;
  upgrade: RealtimeUpgradeOffer | null;
  /** Show "Use offline Whisper + chat model" (the current engine supports realtime). */
  offerCascade: boolean;
  transcriptOpen: boolean;
  onUpgrade: (provider: RealtimeProvider) => void;
  onUseCascade: () => void;
  onMinimize: () => void;
  onToggleTranscript: () => void;
}

/** Call top bar: engine menu, mode, LIVE capture indicator, engine switches, Dock and Transcript. */
export function CallHeader({
  engineMenu,
  activeMode,
  capture,
  upgrade,
  offerCascade,
  transcriptOpen,
  onUpgrade,
  onUseCascade,
  onMinimize,
  onToggleTranscript,
}: CallHeaderProps) {
  return (
    <header className="app-drag flex items-center justify-between gap-3 px-6 pt-10 pb-4">
      <div className="flex flex-wrap items-center gap-2">
        <CallEngineMenu {...engineMenu} />

        <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-xs text-subtle capitalize">
          {activeMode}
        </span>

        {/* Persistent LIVE hardware capture indicator */}
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-subtle">
          <span className={cn('h-1.5 w-1.5 rounded-full', capture.micMuted ? 'bg-rose-400' : 'bg-emerald-400')} />
          <span>{capture.micMuted ? 'Muted' : 'LIVE · Mic'}</span>
          {capture.cameraEnabled && <span className="text-brand-lightest">· Cam</span>}
          {capture.screenShareEnabled && <span className="text-brand-lightest">· Screen</span>}
        </span>

        {/* Transparent opt-in call-scoped engine switch (never changes ModelPicker) */}
        {upgrade && (
          <button
            type="button"
            onClick={() => onUpgrade(upgrade.provider)}
            className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand/15 px-3 py-1 text-xs font-medium text-brand-lightest hover:bg-brand/25 cursor-pointer transition"
            title="Switch this call to ultra-low-latency Live Voice without changing your chat model"
          >
            <Sparkles className="h-3 w-3" />
            Switch call to {upgrade.label}
          </button>
        )}

        {offerCascade && (
          <button
            type="button"
            onClick={onUseCascade}
            className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-subtle hover:text-white cursor-pointer transition"
            title="Use your exact chat model + offline Whisper/Kokoro via Cascade Voice"
          >
            Use offline Whisper + chat model
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onMinimize}
          className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-subtle hover:text-white cursor-pointer transition"
          title="Minimize to floating bar so you can view workspace"
        >
          <Minimize2 className="h-3.5 w-3.5" />
          Dock
        </button>
        <button
          type="button"
          onClick={onToggleTranscript}
          className={cn(
            'flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs cursor-pointer transition',
            transcriptOpen
              ? 'border-brand/40 bg-brand/15 text-brand-lightest'
              : 'border-white/10 bg-white/[0.04] text-subtle hover:text-white'
          )}
        >
          <MessageSquareText className="h-3.5 w-3.5" />
          Transcript
        </button>
      </div>
    </header>
  );
}
