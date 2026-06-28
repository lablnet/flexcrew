import type { CrewCharacterId } from '@flexcrew/core/services/voice/index.js';
import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import type { PendingApproval } from '../../../shared/types/approval.js';
import { latestCaption } from '../lib/voice/callTranscript.js';
import {
  selectBadgeLabel,
  selectCallError,
  selectCallMood,
  selectEngineOptions,
  selectRealtimeUpgrade,
  selectStatusDot,
  type CallEngineOption,
  type RealtimeProvider,
} from '../lib/voice/callView.js';
import { useCallTypedMessage } from './useCallTypedMessage.js';
import type { VoiceCallController } from './useVoiceCall.js';

export interface UseVoiceCallOverlayOptions {
  call: VoiceCallController;
  character: CrewCharacterId;
  customAvatarDataUrl?: string;
  pendingApproval: PendingApproval | null;
  onApprove: (choice: ApprovalChoice) => void;
}

/**
 * View-model adapter for VoiceCallOverlay: turns the call controller into the narrow,
 * grouped props each presentational part needs, so no part receives the whole controller.
 */
export function useVoiceCallOverlay({
  call,
  character,
  customAvatarDataUrl,
  pendingApproval,
  onApprove,
}: UseVoiceCallOverlayOptions) {
  const { media, callState, resolution } = call;
  const typed = useCallTypedMessage(call.sendTextDuringCall);

  const mood = selectCallMood({
    phase: callState.phase,
    agentProcessing: call.agentProcessing,
    hasPendingApproval: !!pendingApproval,
    activeToolLabel: callState.activeToolLabel,
  });
  const badgeLabel = selectBadgeLabel(resolution);
  const avatar = { character, customAvatarDataUrl, mood, levels: call.levels };

  const startCascade = () => void call.startCall({ engine: 'cascade' });
  const startRealtime = (provider: RealtimeProvider) => void call.startCall({ engine: 'native-realtime', provider });
  const toggleCamera = () => void media.toggleCamera();
  const openScreenPicker = () => void media.openScreenPicker();

  const screenPicker = {
    open: media.pickerOpen,
    loading: media.pickerLoading,
    sources: media.pickerSources,
    onClose: () => media.setPickerOpen(false),
    onSelect: (src: Parameters<typeof media.startScreenShare>[0]) => void media.startScreenShare(src),
    onRefresh: openScreenPicker,
  };

  const compactBar = {
    ...avatar,
    badgeLabel,
    statusText: callState.statusText,
    micMuted: call.micMuted,
    cameraEnabled: media.cameraEnabled,
    screenShareEnabled: media.screenShareEnabled,
    onToggleMute: call.toggleMute,
    canInterrupt: call.canInterrupt,
    onInterrupt: call.interruptSpeech,
    onToggleCamera: toggleCamera,
    onToggleScreen: openScreenPicker,
    onExpand: () => call.setMinimized(false),
    onEndCall: call.endCall,
  };

  const header = {
    engineMenu: {
      badgeLabel,
      statusDot: selectStatusDot(callState.phase),
      options: selectEngineOptions(resolution),
      modelPickerDisabled: call.agentProcessing,
      onSelect: (option: CallEngineOption) => (option.provider ? startRealtime(option.provider) : startCascade()),
      onOpenSettings: () => {
        call.endCall();
        call.openVoiceSettings();
      },
    },
    capture: { micMuted: call.micMuted, cameraEnabled: media.cameraEnabled, screenShareEnabled: media.screenShareEnabled },
    upgrade: selectRealtimeUpgrade(resolution),
    offerCascade: !!resolution?.supportsRealtime,
    transcriptOpen: call.transcriptOpen,
    onUpgrade: startRealtime,
    onUseCascade: startCascade,
    onMinimize: () => call.setMinimized(true),
    onToggleTranscript: () => call.setTranscriptOpen(!call.transcriptOpen),
  };

  const caption = call.captionsEnabled ? latestCaption(call.transcript) : null;
  const stage = {
    avatar,
    status: { phase: callState.phase, statusText: callState.statusText, reason: resolution?.reason || null },
    voice: {
      micMuted: call.micMuted,
      userSpeaking: call.userSpeaking,
      canInterrupt: call.canInterrupt,
      showSendNow: call.userSpeaking && resolution?.engine === 'cascade',
      onInterrupt: call.interruptSpeech,
      onSendNow: call.flushSpeechNow,
    },
    approval: pendingApproval,
    onApprove,
    error: selectCallError(callState.error, media.mediaError, resolution?.engine),
    onTryCascade: startCascade,
    preview: {
      cameraStream: media.cameraStream,
      screenStream: media.screenStream,
      screenSourceName: media.screenSourceName,
      cameraDevices: media.cameraDevices,
      selectedCameraId: media.selectedCameraId,
      onSelectCamera: (id: string) => void media.selectCameraDevice(id),
      cameraVideoRef: media.cameraVideoRef,
      screenVideoRef: media.screenVideoRef,
      visionSupported: resolution?.supportsVision ?? true,
      onSnapAndAsk: () => void call.snapAndAsk(),
      onStopCamera: media.stopCamera,
      onStopScreen: media.stopScreenShare,
    },
    caption: caption ? { role: caption.role, text: caption.text } : null,
  };

  const dock = {
    micMuted: call.micMuted,
    cameraEnabled: media.cameraEnabled,
    screenShareEnabled: media.screenShareEnabled,
    captionsEnabled: call.captionsEnabled,
    onToggleMute: call.toggleMute,
    onToggleCamera: toggleCamera,
    onToggleScreen: openScreenPicker,
    onToggleCaptions: () => call.setCaptionsEnabled(!call.captionsEnabled),
    onEndCall: call.endCall,
  };

  const transcript = {
    entries: call.transcript,
    draft: typed,
    onClose: () => call.setTranscriptOpen(false),
  };

  return { screenPicker, compactBar, header, stage, dock, transcript };
}
