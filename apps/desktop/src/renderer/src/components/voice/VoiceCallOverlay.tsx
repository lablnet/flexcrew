import type { CrewCharacterId } from '@flexcrew/core/services/voice/index.js';
import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import type { VoiceCallController } from '../../hooks/useVoiceCall.js';
import { useVoiceCallOverlay } from '../../hooks/useVoiceCallOverlay.js';
import type { PendingApproval } from '../../../../shared/types/approval.js';
import { CallControlsDock } from './CallControlsDock.js';
import { CallHeader } from './CallHeader.js';
import { CallNoticeToast } from './CallNoticeToast.js';
import { CallStage } from './CallStage.js';
import { CallTranscriptDrawer } from './CallTranscriptDrawer.js';
import { CompactCallBar } from './CompactCallBar.js';
import { ScreenSourcePicker } from './ScreenSourcePicker.js';

interface VoiceCallOverlayProps {
  call: VoiceCallController;
  character: CrewCharacterId;
  customAvatarDataUrl?: string;
  activeMode: string;
  pendingApproval: PendingApproval | null;
  onApprove: (choice: ApprovalChoice) => void;
}

/**
 * Immersive ChatGPT-style Interactive Call Mode view + minimized docked bar.
 * Composition root only: call state lives in useVoiceCall, the per-part view model in
 * useVoiceCallOverlay, and markup in the Call* components beside this file.
 */
export function VoiceCallOverlay({
  call,
  character,
  customAvatarDataUrl,
  activeMode,
  pendingApproval,
  onApprove,
}: VoiceCallOverlayProps) {
  const view = useVoiceCallOverlay({ call, character, customAvatarDataUrl, pendingApproval, onApprove });

  if (!call.open) {
    return call.notice ? <CallNoticeToast notice={call.notice} onDismiss={call.dismissNotice} /> : null;
  }

  if (call.minimized) {
    return (
      <>
        <CompactCallBar {...view.compactBar} />
        <ScreenSourcePicker {...view.screenPicker} />
      </>
    );
  }

  return (
    <div
      role="dialog"
      aria-label="Interactive voice call"
      className="fixed inset-0 z-40 flex bg-surface-canvas/95 backdrop-blur-xl animate-pop-in"
    >
      {/* Main call stage */}
      <div className="flex min-w-0 flex-1 flex-col">
        <CallHeader {...view.header} activeMode={activeMode} />
        <CallStage {...view.stage} />
        <CallControlsDock {...view.dock} />
      </div>

      {/* Optional live transcript & type-while-on-call drawer */}
      {call.transcriptOpen && <CallTranscriptDrawer {...view.transcript} />}

      <ScreenSourcePicker {...view.screenPicker} />
    </div>
  );
}
