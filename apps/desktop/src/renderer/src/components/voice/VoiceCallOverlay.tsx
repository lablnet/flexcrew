import { useState } from 'react';
import {
  Captions,
  ChevronDown,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  PhoneOff,
  Send,
  Settings2,
  ShieldAlert,
  Sparkles,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  derivePresenceMood,
  type CrewCharacterId,
} from '@flexcrew/core/services/voice/index.js';
import { cn } from '@lablnet/ui';
import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import type { useVoiceCall } from '../../hooks/useVoiceCall.js';
import type { PendingApproval } from '../../../../shared/types/approval.js';
import { CrewCharacter } from '../crews/CrewCharacter.js';
import { ModelPicker } from '../settings/ModelPicker.js';
import { MediaSharePreview } from './MediaSharePreview.js';
import { ScreenSourcePicker } from './ScreenSourcePicker.js';
import { CompactCallBar } from './CompactCallBar.js';

interface VoiceCallOverlayProps {
  call: ReturnType<typeof useVoiceCall>;
  character: CrewCharacterId;
  customAvatarDataUrl?: string;
  activeMode: string;
  pendingApproval: PendingApproval | null;
  onApprove: (choice: ApprovalChoice) => void;
}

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

  if (!call.open) return null;

  const mood = derivePresenceMood({
    callActive: true,
    callPhase: call.callState.phase,
    dictating: false,
    agentProcessing: call.agentProcessing,
    hasPendingApproval: !!pendingApproval,
    activeToolLabel: call.callState.activeToolLabel,
    recentCompletion: false,
    hasError: call.callState.phase === 'error',
  });

  const audioLevel = Math.max(call.inputLevel, call.outputLevel);
  const badgeLabel = call.resolution?.badgeLabel ?? 'Voice Call';
  const latestCaption = [...call.transcript].reverse().find((t) => t.role !== 'tool');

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
          audioLevel={audioLevel}
          badgeLabel={badgeLabel}
          statusText={call.callState.statusText}
          micMuted={call.micMuted}
          cameraEnabled={call.media.cameraEnabled}
          screenShareEnabled={call.media.screenShareEnabled}
          onToggleMute={call.toggleMute}
          onToggleCamera={() => void call.media.toggleCamera()}
          onToggleScreen={() => void call.media.openScreenPicker()}
          onExpand={() => call.setMinimized(false)}
          onEndCall={call.endCall}
        />
        <ScreenSourcePicker
          open={call.media.pickerOpen}
          loading={call.media.pickerLoading}
          sources={call.media.pickerSources}
          onClose={() => call.media.setPickerOpen(false)}
          onSelect={(src) => void call.media.startScreenShare(src)}
          onRefresh={() => void call.media.openScreenPicker()}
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
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-surface-elevated px-3 py-1 text-xs font-medium text-white hover:border-brand/40 cursor-pointer transition"
                title="Choose voice call engine / model"
              >
                <span
                  className={cn(
                    'h-2 w-2 rounded-full',
                    call.callState.phase === 'error'
                      ? 'bg-rose-400'
                      : call.callState.phase === 'connecting'
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-emerald-400 animate-pulse'
                  )}
                />
                <span>{badgeLabel}</span>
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
                      <span>Selected Chat Model (Cascade)</span>
                      {call.resolution?.engine === 'cascade' && (
                        <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] text-brand-on">Active</span>
                      )}
                    </div>
                    <span className="text-[11px] text-subtle">
                      Uses your downloaded Offline Whisper / Kokoro + {call.resolution?.chatModel ?? 'active chat model'}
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
                        <span>OpenAI Realtime (Live WebRTC)</span>
                        {call.resolution?.engine === 'openai-realtime' && (
                          <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] text-brand-on">Active</span>
                        )}
                      </div>
                      <span className="text-[11px] text-subtle">
                        Direct speech-to-speech via OpenAI gpt-realtime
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
                        <span>Google Gemini Live (Native Audio)</span>
                        {call.resolution?.engine === 'gemini-live' && (
                          <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] text-brand-on">Active</span>
                        )}
                      </div>
                      <span className="text-[11px] text-subtle">
                        Direct speech-to-speech via Gemini Live WebSocket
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
              {call.media.cameraEnabled && <span className="text-brand-lightest">· Cam</span>}
              {call.media.screenShareEnabled && <span className="text-brand-lightest">· Screen</span>}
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
          <CrewCharacter
            character={character}
            customAvatarDataUrl={customAvatarDataUrl}
            mood={mood}
            audioLevel={audioLevel}
            size="xl"
          />

          <div className="text-center space-y-2 max-w-xl">
            <p className="m-0 text-base font-medium text-white">{call.callState.statusText}</p>
            {call.resolution?.reason && (
              <p className="m-0 text-xs text-subtle">{call.resolution.reason}</p>
            )}

            {/* Live multi-bar Microphone & Agent Voice Waveform Visualizer */}
            <div className="pt-2 flex flex-col items-center gap-2">
              <div
                aria-label="Live audio waveform"
                className="flex h-9 items-center justify-center gap-1.5 rounded-full border border-white/10 bg-surface-elevated/75 px-4 py-1.5 shadow-inner"
              >
                <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-subtle">
                  {call.callState.phase === 'speaking'
                    ? 'Agent Voice'
                    : call.micMuted
                      ? 'Mic Muted'
                      : call.userSpeaking || call.inputLevel > 0.08
                        ? 'Mic Active'
                        : 'Mic Ready'}
                </span>
                {[0.38, 0.62, 0.85, 1, 0.92, 0.75, 1, 0.82, 0.58, 0.36].map((weight, idx) => {
                  const activeLvl =
                    call.callState.phase === 'speaking'
                      ? Math.max(0.22, call.outputLevel)
                      : call.micMuted
                        ? 0
                        : call.inputLevel;
                  const barHeight = Math.max(4, Math.round(4 + activeLvl * 22 * weight));
                  return (
                    <span
                      key={idx}
                      className={cn(
                        'w-1 rounded-full transition-all duration-75',
                        call.callState.phase === 'speaking'
                          ? 'bg-brand-lighter'
                          : call.micMuted
                            ? 'bg-rose-400/40'
                            : activeLvl > 0.06
                              ? 'bg-emerald-400'
                              : 'bg-white/25'
                      )}
                      style={{ height: `${barHeight}px` }}
                    />
                  );
                })}
              </div>

              {call.userSpeaking && call.resolution?.engine === 'cascade' && (
                <button
                  type="button"
                  onClick={call.flushSpeechNow}
                  className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25 cursor-pointer transition"
                >
                  Done speaking — Send now
                </button>
              )}
            </div>
          </div>

          {pendingApproval && (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-100 max-w-lg w-full">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-amber-200">Tool approval required ({pendingApproval.type})</div>
                  <p className="mt-1 mb-0 max-h-20 overflow-y-auto whitespace-pre-wrap break-words text-[11px] text-amber-100/90">
                    {pendingApproval.details}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onApprove('deny')}
                  className="rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs text-white hover:bg-red-500/25 cursor-pointer"
                >
                  Deny
                </button>
                {!['skill_network', 'integration_action', 'filesystem_access'].includes(pendingApproval.type) && (
                  <button
                    type="button"
                    onClick={() => onApprove('always')}
                    className="rounded-lg border border-white/15 bg-white/[0.1] px-2.5 py-1 text-xs text-white hover:bg-white/[0.18] cursor-pointer"
                  >
                    Always allow
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onApprove('once')}
                  className="rounded-lg border-0 bg-brand px-3 py-1 text-xs font-semibold text-brand-on hover:bg-brand-light cursor-pointer"
                >
                  Allow once
                </button>
              </div>
            </div>
          )}

          {(call.callState.error || call.media.mediaError) && (
            <div
              role="alert"
              className="flex items-center gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 max-w-lg"
            >
              <span>{call.callState.error || call.media.mediaError}</span>
              {call.callState.error && call.resolution?.engine !== 'cascade' && (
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
            cameraStream={call.media.cameraStream}
            screenStream={call.media.screenStream}
            screenSourceName={call.media.screenSourceName}
            cameraDevices={call.media.cameraDevices}
            selectedCameraId={call.media.selectedCameraId}
            onSelectCamera={(id) => void call.media.selectCameraDevice(id)}
            cameraVideoRef={call.media.cameraVideoRef}
            screenVideoRef={call.media.screenVideoRef}
            visionSupported={call.resolution?.supportsVision ?? true}
            onSnapAndAsk={() => void call.snapAndAsk()}
            onStopCamera={call.media.stopCamera}
            onStopScreen={call.media.stopScreenShare}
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
              onClick={() => void call.media.toggleCamera()}
              title={call.media.cameraEnabled ? 'Turn off camera' : 'Share camera'}
              className={cn(
                'grid h-12 w-12 place-items-center rounded-full border-0 cursor-pointer transition',
                call.media.cameraEnabled
                  ? 'bg-brand text-brand-on hover:bg-brand-light'
                  : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
              )}
            >
              {call.media.cameraEnabled ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => void call.media.openScreenPicker()}
              title={call.media.screenShareEnabled ? 'Stop sharing screen' : 'Share screen or window'}
              className={cn(
                'grid h-12 w-12 place-items-center rounded-full border-0 cursor-pointer transition',
                call.media.screenShareEnabled
                  ? 'bg-brand text-brand-on hover:bg-brand-light'
                  : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
              )}
            >
              {call.media.screenShareEnabled ? <Monitor className="h-5 w-5" /> : <MonitorOff className="h-5 w-5" />}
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
        <aside className="flex w-88 shrink-0 flex-col border-l border-white/[0.08] bg-surface-sidebar">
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
                    'rounded-2xl px-3 py-2 text-xs leading-relaxed',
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
        open={call.media.pickerOpen}
        loading={call.media.pickerLoading}
        sources={call.media.pickerSources}
        onClose={() => call.media.setPickerOpen(false)}
        onSelect={(src) => void call.media.startScreenShare(src)}
        onRefresh={() => void call.media.openScreenPicker()}
      />
    </div>
  );
}
