import { useState } from 'react';
import {
  Captions,
  ChevronDown,
  Hand,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  PhoneOff,
  Send,
  Settings2,
  Sparkles,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type { CrewCharacterId } from '@flexcrew/core/services/voice/index.js';
import { cn } from '@lablnet/ui';
import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import type { VoiceCallController } from '../../hooks/useVoiceCall.js';
import type { PendingApproval } from '../../../../shared/types/approval.js';
import { latestCaption as selectLatestCaption } from '../../lib/voice/callTranscript.js';
import { selectCallMood, selectStatusDot, type StatusDotTone } from '../../lib/voice/callView.js';
import { CallApprovalCard } from './CallApprovalCard.js';
import { CallAudioMeter, LiveCrewCharacter } from './CallLevelViews.js';
import { ModelPicker } from '../settings/ModelPicker.js';
import { MediaSharePreview } from './MediaSharePreview.js';
import { ScreenSourcePicker } from './ScreenSourcePicker.js';
import { CompactCallBar } from './CompactCallBar.js';

interface VoiceCallOverlayProps {
  call: VoiceCallController;
  character: CrewCharacterId;
  customAvatarDataUrl?: string;
  activeMode: string;
  pendingApproval: PendingApproval | null;
  onApprove: (choice: ApprovalChoice) => void;
}

const STATUS_DOT: Record<StatusDotTone, string> = {
  error: 'bg-rose-400',
  connecting: 'bg-amber-400 animate-pulse',
  live: 'bg-emerald-400 animate-pulse',
};

/**
 * Immersive ChatGPT-style Interactive Call Mode view + minimized docked bar.
 * Purely presentational: all WebRTC, Gemini Live, Cascade STT/TTS, and media state live in useVoiceCall.
 */
export function VoiceCallOverlay({
  call,
  character,
  customAvatarDataUrl,
  activeMode,
  pendingApproval,
  onApprove,
}: VoiceCallOverlayProps) {
  const [draftText, setDraftText] = useState('');
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);

  const { media, callState } = call;

  if (!call.open) {
    return call.notice ? (
      <div
        role="status"
        className="fixed bottom-5 right-5 z-40 flex max-w-sm items-center gap-3 rounded-2xl border border-white/15 bg-surface-elevated/95 px-4 py-2.5 text-xs text-white shadow-2xl"
      >
        <span>{call.notice}</span>
        <button
          type="button"
          onClick={call.dismissNotice}
          aria-label="Dismiss notice"
          className="grid h-6 w-6 shrink-0 place-items-center rounded-lg border-0 bg-transparent text-subtle hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    ) : null;
  }

  const mood = selectCallMood({
    phase: callState.phase,
    agentProcessing: call.agentProcessing,
    hasPendingApproval: !!pendingApproval,
    activeToolLabel: callState.activeToolLabel,
  });
  const badgeLabel = call.resolution?.badgeLabel ?? 'Voice Call';
  const latestCaption = selectLatestCaption(call.transcript);

  const submitTyped = () => {
    if (!draftText.trim()) return;
    call.sendTextDuringCall(draftText);
    setDraftText('');
  };

  if (call.minimized) {
    return (
      <>
        <CompactCallBar
          character={character}
          customAvatarDataUrl={customAvatarDataUrl}
          mood={mood}
          levels={call.levels}
          badgeLabel={badgeLabel}
          statusText={callState.statusText}
          micMuted={call.micMuted}
          cameraEnabled={media.cameraEnabled}
          screenShareEnabled={media.screenShareEnabled}
          onToggleMute={call.toggleMute}
          canInterrupt={call.canInterrupt}
          onInterrupt={call.interruptSpeech}
          onToggleCamera={() => void media.toggleCamera()}
          onToggleScreen={() => void media.openScreenPicker()}
          onExpand={() => call.setMinimized(false)}
          onEndCall={call.endCall}
        />
        <ScreenSourcePicker
          open={media.pickerOpen}
          loading={media.pickerLoading}
          sources={media.pickerSources}
          onClose={() => media.setPickerOpen(false)}
          onSelect={(src) => void media.startScreenShare(src)}
          onRefresh={() => void media.openScreenPicker()}
        />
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
        {/* Top bar */}
        <header className="app-drag flex items-center justify-between gap-3 px-6 pt-10 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            {/* Clickable Call Engine / Model Picker dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setEngineMenuOpen((prev) => !prev)}
                className="inline-flex max-w-full items-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-surface-elevated px-3 py-1 text-xs font-medium text-white hover:border-brand/40 cursor-pointer transition"
                title="Choose voice call engine / model"
              >
                <span className={cn('h-2 w-2 shrink-0 rounded-full', STATUS_DOT[selectStatusDot(callState.phase)])} />
                <span className="truncate">{badgeLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 text-subtle" />
              </button>

              {engineMenuOpen && (
                <div className="absolute left-0 top-full z-50 mt-2 w-80 rounded-2xl border border-white/12 bg-surface-elevated p-2 shadow-2xl backdrop-blur-xl">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-subtle">
                    Choose Call Engine
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEngineMenuOpen(false);
                      void call.startCall({ engine: 'cascade' });
                    }}
                    className={cn(
                      'flex w-full flex-col items-start gap-0.5 rounded-xl px-3 py-2 text-left cursor-pointer border-0 transition',
                      call.resolution?.engine === 'cascade'
                        ? 'bg-brand/20 text-white'
                        : 'bg-transparent text-subtle hover:bg-white/[0.06] hover:text-white'
                    )}
                  >
                    <div className="flex w-full items-center justify-between text-xs font-semibold text-white">
                      <span>My chat model</span>
                      {call.resolution?.engine === 'cascade' && (
                        <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] text-brand-on">Active</span>
                      )}
                    </div>
                    <span className="text-[11px] text-subtle">
                      {call.resolution?.chatModel ?? 'Your chat model'} listens and answers out loud
                    </span>
                  </button>

                  {(call.resolution?.realtimeUpgradeProviders ?? []).includes('openai') && (
                    <button
                      type="button"
                      onClick={() => {
                        setEngineMenuOpen(false);
                        void call.startCall({ engine: 'native-realtime', provider: 'openai' });
                      }}
                      className={cn(
                        'mt-1 flex w-full flex-col items-start gap-0.5 rounded-xl px-3 py-2 text-left cursor-pointer border-0 transition',
                        call.resolution?.engine === 'openai-realtime'
                          ? 'bg-brand/20 text-white'
                          : 'bg-transparent text-subtle hover:bg-white/[0.06] hover:text-white'
                      )}
                    >
                      <div className="flex w-full items-center justify-between text-xs font-semibold text-white">
                        <span>OpenAI live voice</span>
                        {call.resolution?.engine === 'openai-realtime' && (
                          <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] text-brand-on">Active</span>
                        )}
                      </div>
                      <span className="text-[11px] text-subtle">
                        Fast, natural conversation you can interrupt
                      </span>
                    </button>
                  )}

                  {(call.resolution?.realtimeUpgradeProviders ?? []).includes('google') && (
                    <button
                      type="button"
                      onClick={() => {
                        setEngineMenuOpen(false);
                        void call.startCall({ engine: 'native-realtime', provider: 'google' });
                      }}
                      className={cn(
                        'mt-1 flex w-full flex-col items-start gap-0.5 rounded-xl px-3 py-2 text-left cursor-pointer border-0 transition',
                        call.resolution?.engine === 'gemini-live'
                          ? 'bg-brand/20 text-white'
                          : 'bg-transparent text-subtle hover:bg-white/[0.06] hover:text-white'
                      )}
                    >
                      <div className="flex w-full items-center justify-between text-xs font-semibold text-white">
                        <span>Gemini live voice</span>
                        {call.resolution?.engine === 'gemini-live' && (
                          <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] text-brand-on">Active</span>
                        )}
                      </div>
                      <span className="text-[11px] text-subtle">
                        Fast, natural conversation you can interrupt
                      </span>
                    </button>
                  )}

                  <div className="mt-1.5 border-t border-white/[0.08] pt-2 px-2 space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                      Chat / Cascade Model
                    </div>
                    <ModelPicker disabled={call.agentProcessing} />
                    <button
                      type="button"
                      onClick={() => {
                        setEngineMenuOpen(false);
                        call.endCall();
                        call.openVoiceSettings();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl border-0 bg-transparent px-2 py-1.5 text-left text-xs text-subtle hover:bg-white/[0.06] hover:text-white cursor-pointer"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      <span>Open Voice &amp; Offline Models Settings…</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-xs text-subtle capitalize">
              {activeMode}
            </span>

            {/* Persistent LIVE hardware capture indicator */}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-subtle">
              <span className={cn('h-1.5 w-1.5 rounded-full', call.micMuted ? 'bg-rose-400' : 'bg-emerald-400')} />
              <span>{call.micMuted ? 'Muted' : 'LIVE · Mic'}</span>
              {media.cameraEnabled && <span className="text-brand-lightest">· Cam</span>}
              {media.screenShareEnabled && <span className="text-brand-lightest">· Screen</span>}
            </span>

            {/* Transparent opt-in call-scoped engine switch (never changes ModelPicker) */}
            {call.resolution?.canOfferRealtimeUpgrade && call.resolution.realtimeUpgradeProviders.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  void call.startCall({
                    engine: 'native-realtime',
                    provider: call.resolution!.realtimeUpgradeProviders[0]!,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand/15 px-3 py-1 text-xs font-medium text-brand-lightest hover:bg-brand/25 cursor-pointer transition"
                title="Switch this call to ultra-low-latency Live Voice without changing your chat model"
              >
                <Sparkles className="h-3 w-3" />
                Switch call to {call.resolution.realtimeUpgradeProviders[0] === 'openai' ? 'OpenAI Live' : 'Gemini Live'}
              </button>
            )}

            {call.resolution?.supportsRealtime && (
              <button
                type="button"
                onClick={() => void call.startCall({ engine: 'cascade' })}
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
              onClick={() => call.setMinimized(true)}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-subtle hover:text-white cursor-pointer transition"
              title="Minimize to floating bar so you can view workspace"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              Dock
            </button>
            <button
              type="button"
              onClick={() => call.setTranscriptOpen(!call.transcriptOpen)}
              className={cn(
                'flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs cursor-pointer transition',
                call.transcriptOpen
                  ? 'border-brand/40 bg-brand/15 text-brand-lightest'
                  : 'border-white/10 bg-white/[0.04] text-subtle hover:text-white'
              )}
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              Transcript
            </button>
          </div>
        </header>

        {/* Center reactive Crew / Orb stage */}
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-6">
          <LiveCrewCharacter
            character={character}
            customAvatarDataUrl={customAvatarDataUrl}
            mood={mood}
            levels={call.levels}
            size="xl"
          />

          <div className="text-center space-y-2 max-w-xl">
            <p className="m-0 text-base font-medium text-white">{callState.statusText}</p>
            {call.resolution?.reason && (
              <p className="m-0 text-xs text-subtle">{call.resolution.reason}</p>
            )}

            {/* Live multi-bar Microphone & Agent Voice Waveform Visualizer */}
            <div className="pt-2 flex flex-col items-center gap-2">
              <CallAudioMeter
                levels={call.levels}
                phase={callState.phase}
                micMuted={call.micMuted}
                userSpeaking={call.userSpeaking}
              />

              {call.canInterrupt && (
                <button
                  type="button"
                  onClick={call.interruptSpeech}
                  title="Stop FlexCrew and talk (Space)"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-4 py-1.5 text-xs font-medium text-white hover:bg-white/[0.15] cursor-pointer transition"
                >
                  <Hand className="h-3.5 w-3.5" />
                  Interrupt
                  <kbd className="rounded border border-white/15 px-1 font-sans text-[10px] text-subtle">Space</kbd>
                </button>
              )}

              {call.userSpeaking && call.resolution?.engine === 'cascade' && (
                <button
                  type="button"
                  onClick={call.flushSpeechNow}
                  className="rounded-full border border-emerald-400/30 bg-emerald-400/15 px-3 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-400/25 cursor-pointer transition"
                >
                  Done speaking — Send now
                </button>
              )}
            </div>
          </div>

          {pendingApproval && <CallApprovalCard approval={pendingApproval} onApprove={onApprove} />}

          {(callState.error || media.mediaError) && (
            <div
              role="alert"
              className="flex items-center gap-3 rounded-2xl border border-rose-400/30 bg-rose-400/10 px-4 py-2.5 text-xs text-rose-300 max-w-lg"
            >
              <span>{callState.error || media.mediaError}</span>
              {callState.error && call.resolution?.engine !== 'cascade' && (
                <button
                  type="button"
                  onClick={() => void call.startCall({ engine: 'cascade' })}
                  className="shrink-0 rounded-lg border-0 bg-white/15 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/25 cursor-pointer"
                >
                  Try Cascade
                </button>
              )}
            </div>
          )}

          {/* Live screen share & camera preview */}
          <MediaSharePreview
            cameraStream={media.cameraStream}
            screenStream={media.screenStream}
            screenSourceName={media.screenSourceName}
            cameraDevices={media.cameraDevices}
            selectedCameraId={media.selectedCameraId}
            onSelectCamera={(id) => void media.selectCameraDevice(id)}
            cameraVideoRef={media.cameraVideoRef}
            screenVideoRef={media.screenVideoRef}
            visionSupported={call.resolution?.supportsVision ?? true}
            onSnapAndAsk={() => void call.snapAndAsk()}
            onStopCamera={media.stopCamera}
            onStopScreen={media.stopScreenShare}
          />

          {/* Live captions */}
          {call.captionsEnabled && latestCaption && (
            <div className="max-w-2xl rounded-2xl border border-white/[0.08] bg-surface-elevated/80 px-4 py-2.5 text-center text-sm text-white shadow">
              <span className="mr-2 text-[11px] font-semibold uppercase tracking-wide text-subtle">
                {latestCaption.role === 'user' ? 'You' : 'FlexCrew'}
              </span>
              <span>{latestCaption.text}</span>
            </div>
          )}
        </div>

        {/* Bottom call control dock */}
        <footer className="flex flex-col items-center gap-2 pb-6 pt-3">
          <div className="flex items-center gap-3 rounded-full border border-white/10 bg-surface-elevated/90 px-4 py-2.5 shadow-2xl">
            <button
              type="button"
              onClick={call.toggleMute}
              title={call.micMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={cn(
                'grid h-12 w-12 place-items-center rounded-full border-0 cursor-pointer transition',
                call.micMuted
                  ? 'bg-red-500/20 text-red-300 hover:bg-red-500/30'
                  : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
              )}
            >
              {call.micMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => void media.toggleCamera()}
              title={media.cameraEnabled ? 'Turn off camera' : 'Share camera'}
              className={cn(
                'grid h-12 w-12 place-items-center rounded-full border-0 cursor-pointer transition',
                media.cameraEnabled
                  ? 'bg-brand text-brand-on hover:bg-brand-light'
                  : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
              )}
            >
              {media.cameraEnabled ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => void media.openScreenPicker()}
              title={media.screenShareEnabled ? 'Stop sharing screen' : 'Share screen or window'}
              className={cn(
                'grid h-12 w-12 place-items-center rounded-full border-0 cursor-pointer transition',
                media.screenShareEnabled
                  ? 'bg-brand text-brand-on hover:bg-brand-light'
                  : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
              )}
            >
              {media.screenShareEnabled ? <Monitor className="h-5 w-5" /> : <MonitorOff className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => call.setCaptionsEnabled(!call.captionsEnabled)}
              title={call.captionsEnabled ? 'Hide live captions' : 'Show live captions'}
              className={cn(
                'grid h-12 w-12 place-items-center rounded-full border-0 cursor-pointer transition',
                call.captionsEnabled
                  ? 'bg-white/[0.14] text-white'
                  : 'bg-white/[0.06] text-subtle hover:text-white'
              )}
            >
              <Captions className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={call.endCall}
              title="End call"
              className="grid h-12 w-14 place-items-center rounded-full border-0 bg-red-500 text-solid hover:bg-red-600 cursor-pointer transition"
            >
              <PhoneOff className="h-5 w-5" />
            </button>
          </div>
          <p className="m-0 text-[11px] text-subtle-dim">Press M to mute · Esc to dock while working</p>
        </footer>
      </div>

      {/* Optional live transcript & type-while-on-call drawer */}
      {call.transcriptOpen && (
        // Fixed width (capped on narrow windows) so long messages wrap instead of widening the panel.
        <aside className="flex w-[22rem] max-w-[45%] min-w-0 shrink-0 flex-col border-l border-white/[0.08] bg-surface-sidebar">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-4 pt-10 pb-3">
            <h3 className="m-0 text-sm font-semibold text-white">Live Transcript</h3>
            <button
              type="button"
              onClick={() => call.setTranscriptOpen(false)}
              className="grid h-7 w-7 place-items-center rounded-lg border-0 bg-transparent text-subtle hover:bg-white/[0.06] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {call.transcript.length === 0 ? (
              <p className="text-xs text-subtle">Speak or type below — transcripts save automatically to this chat.</p>
            ) : (
              call.transcript.map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    'min-w-0 whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-xs leading-relaxed',
                    item.role === 'user'
                      ? 'ml-6 bg-brand/20 text-white'
                      : item.role === 'tool'
                        ? 'border border-white/[0.08] bg-white/[0.03] text-subtle italic'
                        : 'mr-4 bg-surface-elevated text-white'
                  )}
                >
                  <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-subtle">
                    {item.role === 'user' ? 'You' : item.role === 'tool' ? 'Workspace Tool' : 'FlexCrew'}
                  </div>
                  {item.text}
                </div>
              ))
            )}
          </div>
          <form
            className="flex items-center gap-2 border-t border-white/[0.06] p-3"
            onSubmit={(e) => {
              e.preventDefault();
              submitTyped();
            }}
          >
            <input
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Type a message during call…"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-surface-input px-3 py-2 text-xs text-white outline-none placeholder:text-subtle/60 focus:border-brand/50"
            />
            <button
              type="submit"
              disabled={!draftText.trim()}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border-0 bg-brand text-brand-on disabled:opacity-40 cursor-pointer"
              title="Send during call"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </aside>
      )}

      <ScreenSourcePicker
        open={media.pickerOpen}
        loading={media.pickerLoading}
        sources={media.pickerSources}
        onClose={() => media.setPickerOpen(false)}
        onSelect={(src) => void media.startScreenShare(src)}
        onRefresh={() => void media.openScreenPicker()}
      />
    </div>
  );
}
