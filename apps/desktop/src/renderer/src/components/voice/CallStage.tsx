import type { ComponentProps } from 'react';
import { Hand } from 'lucide-react';
import type { VoiceCallPhase, VoiceTranscriptEntry } from '@flexcrew/core/services/voice/index.js';
import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import type { PendingApproval } from '../../../../shared/types/approval.js';
import { speakerLabel, type CallErrorView } from '../../lib/voice/callView.js';
import { CallApprovalCard } from './CallApprovalCard.js';
import { CallAudioMeter, LiveCrewCharacter } from './CallLevelViews.js';
import { MediaSharePreview } from './MediaSharePreview.js';

export interface CallStageStatus {
  phase: VoiceCallPhase;
  statusText: string;
  /** Why this engine was chosen; omitted when empty. */
  reason: string | null;
}

export interface CallStageVoice {
  micMuted: boolean;
  userSpeaking: boolean;
  canInterrupt: boolean;
  /** Show "Done speaking — Send now" (user is talking on a Cascade call). */
  showSendNow: boolean;
  onInterrupt: () => void;
  onSendNow: () => void;
}

export interface CallStageProps {
  avatar: Omit<ComponentProps<typeof LiveCrewCharacter>, 'size'>;
  status: CallStageStatus;
  voice: CallStageVoice;
  approval: PendingApproval | null;
  onApprove: (choice: ApprovalChoice) => void;
  error: CallErrorView | null;
  onTryCascade: () => void;
  preview: ComponentProps<typeof MediaSharePreview>;
  /** Latest caption, or null when captions are off or nothing was said yet. */
  caption: Pick<VoiceTranscriptEntry, 'role' | 'text'> | null;
}

/** Centre of the call: orb, status, waveform, interrupt/send controls, approval, errors, media and captions. */
export function CallStage({
  avatar,
  status,
  voice,
  approval,
  onApprove,
  error,
  onTryCascade,
  preview,
  caption,
}: CallStageProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-6">
      <LiveCrewCharacter {...avatar} size="xl" />

      <div className="text-center space-y-2 max-w-xl">
        <p className="m-0 text-base font-medium text-white">{status.statusText}</p>
        {status.reason && <p className="m-0 text-xs text-subtle">{status.reason}</p>}

        {/* Live multi-bar Microphone & Agent Voice Waveform Visualizer */}
        <div className="pt-2 flex flex-col items-center gap-2">
          <CallAudioMeter
            levels={avatar.levels}
            phase={status.phase}
            micMuted={voice.micMuted}
            userSpeaking={voice.userSpeaking}
          />

          {voice.canInterrupt && (
            <button
              type="button"
              onClick={voice.onInterrupt}
              title="Stop FlexCrew and talk (Space)"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-4 py-1.5 text-xs font-medium text-white hover:bg-white/[0.15] cursor-pointer transition"
            >
              <Hand className="h-3.5 w-3.5" />
              Interrupt
              <kbd className="rounded border border-white/15 px-1 font-sans text-[10px] text-subtle">Space</kbd>
            </button>
          )}

          {voice.showSendNow && (
            <button
              type="button"
              onClick={voice.onSendNow}
              className="rounded-full border border-emerald-400/30 bg-emerald-400/15 px-3 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-400/25 cursor-pointer transition"
            >
              Done speaking — Send now
            </button>
          )}
        </div>
      </div>

      {approval && <CallApprovalCard approval={approval} onApprove={onApprove} />}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-2xl border border-rose-400/30 bg-rose-400/10 px-4 py-2.5 text-xs text-rose-300 max-w-lg"
        >
          <span>{error.message}</span>
          {error.offerCascade && (
            <button
              type="button"
              onClick={onTryCascade}
              className="shrink-0 rounded-lg border-0 bg-white/15 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/25 cursor-pointer"
            >
              Try Cascade
            </button>
          )}
        </div>
      )}

      {/* Live screen share & camera preview */}
      <MediaSharePreview {...preview} />

      {/* Live captions */}
      {caption && (
        <div className="max-w-2xl rounded-2xl border border-white/[0.08] bg-surface-elevated/80 px-4 py-2.5 text-center text-sm text-white shadow">
          <span className="mr-2 text-[11px] font-semibold uppercase tracking-wide text-subtle">
            {speakerLabel(caption.role)}
          </span>
          <span>{caption.text}</span>
        </div>
      )}
    </div>
  );
}
