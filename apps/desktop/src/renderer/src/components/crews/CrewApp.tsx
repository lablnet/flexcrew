import {
  ExternalLink,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  Phone,
  PhoneOff,
  Send,
  ShieldAlert,
  Square,
  Video,
  X,
} from 'lucide-react';
import { cn } from '@lablnet/ui';
import { useCrewCompanion } from '../../hooks/useCrewCompanion.js';
import { CrewCharacter } from './CrewCharacter.js';
import { DictationStatusStrip } from '../chat/attachments/DictationStatusStrip.js';

/**
 * Floating Desktop Crew companion UI (like ChatGPT Pets) rendered in a transparent always-on-top window.
 * Purely presentational: click-through, dragging, presence sync, and quick actions live in useCrewCompanion.
 */
export function CrewApp() {
  const crew = useCrewCompanion();
  const { presence } = crew;
  const audioLevel = Math.max(presence.inputLevel, presence.outputLevel, crew.dictation.button.level);
  const showControls = crew.expanded || crew.promptOpen || presence.callActive || !!presence.pendingApproval;

  return (
    <div
      className="flex h-full w-full flex-col items-center justify-end p-3 select-none bg-transparent"
      onMouseLeave={() => {
        if (!crew.promptOpen) crew.setInteractive(false);
      }}
    >
      {/* Approval / reply compact floating bubble */}
      {crew.approval.approval ? (
        <CrewApprovalBubble approval={crew.approval} onHover={() => crew.setInteractive(true)} onOpenMain={crew.focusMain} />
      ) : crew.expanded && presence.lastReplyPreview && !crew.promptOpen ? (
        <button
          type="button"
          onMouseEnter={() => crew.setInteractive(true)}
          onClick={crew.focusMain}
          className="mb-2 max-w-[244px] rounded-2xl border border-white/10 bg-surface-elevated/95 px-3 py-2 text-left text-[11px] leading-relaxed text-white shadow-xl backdrop-blur-md cursor-pointer"
          title="Open conversation in FlexCrew"
        >
          <span className="line-clamp-3">{presence.lastReplyPreview}</span>
        </button>
      ) : null}

      {/* Draggable reactive Crew character */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`FlexCrew companion: ${presence.statusText}`}
        onMouseEnter={() => crew.setInteractive(true)}
        onPointerDown={crew.onPointerDown}
        onPointerMove={crew.onPointerMove}
        onPointerUp={crew.onPointerUp}
        onPointerCancel={crew.onPointerCancel}
        onLostPointerCapture={crew.onPointerCancel}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') crew.setExpanded(!crew.expanded);
        }}
        className="group relative flex flex-col items-center cursor-grab active:cursor-grabbing"
      >
        <CrewCharacter
          character={presence.crewCharacterId}
          customAvatarDataUrl={presence.crewCustomAvatarDataUrl}
          mood={crew.dictation.listening ? 'listening' : presence.mood}
          audioLevel={audioLevel}
          size="lg"
        />

        {/* Status & live hardware pill */}
        <span className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-surface-elevated/90 px-2.5 py-0.5 text-[10px] font-medium text-white shadow backdrop-blur-md">
          {presence.callActive && (
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
          )}
          <span>{crew.dictation.listening ? 'Listening…' : presence.statusText}</span>
          {presence.screenShareEnabled && <Monitor className="h-2.5 w-2.5 text-brand-lighter" />}
          {presence.cameraEnabled && <Video className="h-2.5 w-2.5 text-brand-lighter" />}
        </span>
      </div>

      {/* Hover / expanded Quick Action Dock beneath the Crew */}
      {showControls && (
        <div
          onMouseEnter={() => crew.setInteractive(true)}
          className="mt-2 w-full max-w-[252px] rounded-2xl border border-white/12 bg-surface-elevated/95 p-2 shadow-2xl backdrop-blur-md animate-pop-in"
        >
          <div className="flex items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => crew.setPromptOpen(!crew.promptOpen)}
              title="Quick message"
              className={cn(
                'grid h-8 w-8 place-items-center rounded-xl border-0 cursor-pointer transition',
                crew.promptOpen
                  ? 'bg-brand text-brand-on'
                  : 'bg-white/[0.06] text-subtle hover:bg-white/[0.12] hover:text-white'
              )}
            >
              <MessageSquare className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={crew.dictation.button.onToggle}
              disabled={crew.dictation.button.disabled}
              title={crew.dictation.listening ? 'Stop dictation' : 'Speak quick prompt'}
              className={cn(
                'grid h-8 w-8 place-items-center rounded-xl border-0 cursor-pointer transition',
                crew.dictation.listening
                  ? 'bg-red-500/25 text-red-300 animate-pulse'
                  : 'bg-white/[0.06] text-subtle hover:bg-white/[0.12] hover:text-white'
              )}
            >
              {crew.dictation.listening ? (
                <Square className="h-3 w-3 fill-current" />
              ) : (
                <Mic className="h-3.5 w-3.5" />
              )}
            </button>

            {presence.callActive ? (
              <>
                <button
                  type="button"
                  onClick={crew.toggleMute}
                  title={presence.micMuted ? 'Unmute call' : 'Mute call'}
                  className={cn(
                    'grid h-8 w-8 place-items-center rounded-xl border-0 cursor-pointer transition',
                    presence.micMuted
                      ? 'bg-red-500/20 text-red-300'
                      : 'bg-white/[0.08] text-white hover:bg-white/[0.14]'
                  )}
                >
                  {presence.micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={crew.toggleScreen}
                  title={presence.screenShareEnabled ? 'Stop screen share' : 'Share screen during call'}
                  className={cn(
                    'grid h-8 w-8 place-items-center rounded-xl border-0 cursor-pointer transition',
                    presence.screenShareEnabled
                      ? 'bg-brand text-brand-on'
                      : 'bg-white/[0.08] text-subtle hover:text-white'
                  )}
                >
                  <Monitor className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={crew.endCall}
                  title="End voice call"
                  className="grid h-8 w-8 place-items-center rounded-xl border-0 bg-red-500 text-solid hover:bg-red-600 cursor-pointer transition"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={crew.startCall}
                title="Start interactive voice call"
                className="grid h-8 w-8 place-items-center rounded-xl border-0 bg-brand/20 text-brand-lightest hover:bg-brand hover:text-brand-on cursor-pointer transition"
              >
                <Phone className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={crew.focusMain}
              title="Open FlexCrew window"
              className="grid h-8 w-8 place-items-center rounded-xl border-0 bg-white/[0.06] text-subtle hover:bg-white/[0.12] hover:text-white cursor-pointer transition"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={crew.hide}
              title="Hide Desktop Crew"
              className="grid h-8 w-8 place-items-center rounded-xl border-0 bg-white/[0.04] text-subtle hover:bg-white/[0.1] hover:text-white cursor-pointer transition"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <DictationStatusStrip {...crew.dictation.strip} compact className="mt-1.5" />

          {crew.promptOpen && (
            <form
              className="mt-2 flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                void crew.submitQuickPrompt();
              }}
            >
              <input
                ref={crew.promptInputRef}
                value={crew.promptText}
                onChange={(e) => crew.setPromptText(e.target.value)}
                placeholder="Ask FlexCrew…"
                disabled={crew.sending}
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none placeholder:text-subtle/60 focus:border-brand/50"
              />
              <button
                type="submit"
                disabled={!crew.promptText.trim() || crew.sending}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-xl border-0 bg-brand text-brand-on disabled:opacity-40 cursor-pointer"
                title="Send"
              >
                <Send className="h-3 w-3" />
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

interface CrewApprovalBubbleProps {
  approval: ReturnType<typeof useCrewCompanion>['approval'];
  onHover: () => void;
  onOpenMain: () => void;
}

/**
 * Approval card above the Crew. Safe approvals (host-flagged `crewCanAnswer`) get "Allow once" and
 * "Deny"; everything else points the user to the full approval dialog in the main window.
 */
function CrewApprovalBubble({ approval, onHover, onOpenMain }: CrewApprovalBubbleProps) {
  const pending = approval.approval;
  if (!pending) return null;
  return (
    <div
      role="alertdialog"
      aria-label="Approval needed"
      onMouseEnter={onHover}
      className="mb-2 flex w-full max-w-[252px] flex-col gap-2 rounded-2xl border border-amber-400/40 bg-surface-elevated/95 px-3 py-2.5 text-xs text-amber-300 shadow-xl backdrop-blur-md"
    >
      <div className="flex items-start gap-2">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-amber-300">Needs your approval · {approval.typeLabel}</div>
          <p className="mt-1 mb-0 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed text-white">
            {pending.details}
          </p>
        </div>
      </div>

      {approval.canAnswer ? (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={approval.deny}
            disabled={approval.denyDisabled}
            className="rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs text-white hover:bg-red-500/25 disabled:opacity-40 cursor-pointer"
          >
            Deny
          </button>
          <button
            type="button"
            onClick={approval.allowOnce}
            disabled={approval.allowDisabled}
            className="rounded-lg border-0 bg-brand px-2.5 py-1 text-xs font-medium text-brand-on hover:bg-brand-light disabled:opacity-40 cursor-pointer"
          >
            {approval.busy ? 'Working…' : 'Allow once'}
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-subtle">This needs a closer look.</span>
          <button
            type="button"
            onClick={onOpenMain}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1 text-xs text-white hover:bg-white/[0.14] cursor-pointer"
          >
            <ExternalLink className="h-3 w-3" />
            Open FlexCrew
          </button>
        </div>
      )}

      {approval.error && (
        <p role="alert" className="m-0 text-[11px] text-red-300">
          {approval.error}
        </p>
      )}
    </div>
  );
}
