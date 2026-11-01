import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, Camera, CameraOff, Maximize2, Mic, MicOff, Minimize2, Monitor, MonitorOff, PhoneOff, Radio } from 'lucide-react';
import { InlineError } from '@flexcrew/ui';
import type { useVoiceCall } from '../../hooks/useVoiceCall.js';

type VoiceCallApi = ReturnType<typeof useVoiceCall>;

/** Full-screen & compact interactive voice call UI with live orb, transcript, camera/screen share, and type-while-speaking. */
export function VoiceCallOverlay({ call }: { call: VoiceCallApi }) {
  const [draft, setDraft] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = call.mediaStream;
  }, [call.mediaStream]);

  if (call.phase === 'idle') return null;

  if (call.minimized) {
    return (
      <div className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-full border border-brand/40 bg-surface-elevated px-4 py-2 shadow-2xl">
        <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
        <span className="text-xs font-medium text-white">Voice call ({call.engine === 'openai-realtime' ? 'Realtime' : 'Cascade'})</span>
        <button type="button" onClick={call.toggleMute} aria-label={call.muted ? 'Unmute' : 'Mute'}
          className="cursor-pointer rounded-full border-0 bg-white/10 p-1.5 text-white hover:bg-white/20">
          {call.muted ? <MicOff className="h-3.5 w-3.5 text-red-300" /> : <Mic className="h-3.5 w-3.5" />}
        </button>
        <button type="button" onClick={() => call.setMinimized(false)} aria-label="Expand call"
          className="cursor-pointer rounded-full border-0 bg-white/10 p-1.5 text-white hover:bg-white/20">
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={call.endCall} aria-label="End call"
          className="cursor-pointer rounded-full border-0 bg-red-600 p-1.5 text-solid hover:bg-red-500">
          <PhoneOff className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const submitTyped = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    call.sendTypedMessage(draft);
    setDraft('');
  };

  const orbScale = 1 + call.level * 0.35;

  return (
    <div role="dialog" aria-label="Voice call" className="fixed inset-0 z-50 flex flex-col bg-surface-canvas/95 backdrop-blur-md">
      <header className="flex items-center justify-between border-b border-white/[0.06] px-6 py-4">
        <div className="flex items-center gap-2.5">
          <Radio className="h-4 w-4 text-brand-lighter" />
          <span className="text-sm font-semibold text-white">FlexCrew Voice Call</span>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-2xs text-subtle">
            {call.phase === 'connecting' ? 'Connecting…' : call.engine === 'openai-realtime' ? 'OpenAI Realtime (WebRTC)' : 'Cascade Mode'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Call engine"
            value={call.engine}
            onChange={(e) => void call.startCall(e.target.value === 'cascade' ? 'cascade' : 'openai-realtime')}
            className="rounded-lg border border-white/10 bg-surface-input px-2.5 py-1 text-xs text-white outline-none"
          >
            <option value="openai-realtime">OpenAI Realtime (WebRTC)</option>
            <option value="cascade">Cascade (Any BYOK model)</option>
          </select>
          <button type="button" onClick={() => call.setMinimized(true)} aria-label="Minimize call"
            className="cursor-pointer rounded-lg border border-white/10 bg-white/5 p-1.5 text-subtle hover:text-white">
            <Minimize2 className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-3">
        {/* Stage */}
        <div className="flex flex-col items-center justify-center gap-6 p-8 lg:col-span-2">
          {call.error && <div className="w-full max-w-md"><InlineError message={call.error} /></div>}

          {call.mediaStream ? (
            <video ref={videoRef} autoPlay playsInline muted className="max-h-72 rounded-2xl border border-white/10 bg-black shadow-2xl" />
          ) : (
            <div className="relative flex h-44 w-44 items-center justify-center">
              <div
                style={{ transform: `scale(${orbScale})` }}
                className="h-32 w-32 rounded-full bg-brand/30 blur-xl transition-transform duration-75"
              />
              <div
                style={{ transform: `scale(${1 + call.level * 0.15})` }}
                className="absolute flex h-28 w-28 items-center justify-center rounded-full border border-brand/50 bg-brand/20 text-brand-lighter shadow-2xl transition-transform duration-75"
              >
                {call.muted ? <MicOff className="h-9 w-9 text-red-300" /> : <Mic className="h-9 w-9" />}
              </div>
            </div>
          )}

          <p className="m-0 text-sm text-subtle">
            {call.phase === 'connecting' ? 'Establishing audio connection…' : call.muted ? 'Microphone muted — you can still type below' : 'Listening… speak naturally or type while speaking'}
          </p>

          {/* Controls dock */}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={call.toggleMute} aria-label={call.muted ? 'Unmute' : 'Mute'}
              className={`flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-white/10 transition ${call.muted ? 'bg-red-500/20 text-red-300' : 'bg-white/10 text-white hover:bg-white/20'}`}>
              {call.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>
            <button type="button" onClick={() => void call.toggleCamera()} aria-label="Toggle camera"
              className={`flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-white/10 transition ${call.mediaKind === 'camera' ? 'bg-brand text-brand-on' : 'bg-white/10 text-white hover:bg-white/20'}`}>
              {call.mediaKind === 'camera' ? <CameraOff className="h-5 w-5" /> : <Camera className="h-5 w-5" />}
            </button>
            <button type="button" onClick={() => void call.toggleScreenShare()} aria-label="Share screen"
              className={`flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-white/10 transition ${call.mediaKind === 'screen' ? 'bg-brand text-brand-on' : 'bg-white/10 text-white hover:bg-white/20'}`}>
              {call.mediaKind === 'screen' ? <MonitorOff className="h-5 w-5" /> : <Monitor className="h-5 w-5" />}
            </button>
            <button type="button" onClick={call.endCall} aria-label="Hang up"
              className="flex h-12 w-14 cursor-pointer items-center justify-center rounded-full border-0 bg-red-600 text-solid transition hover:bg-red-500">
              <PhoneOff className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Live transcript + Type while speaking */}
        <aside className="flex min-h-0 flex-col border-t border-white/[0.06] bg-surface-sidebar lg:border-l lg:border-t-0">
          <div className="border-b border-white/[0.06] px-4 py-3 text-xs font-semibold uppercase tracking-wide text-subtle-dim">
            Live transcript
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {call.transcript.length === 0 ? (
              <p className="text-xs text-subtle-dim">Spoken and typed turns appear here in real time.</p>
            ) : (
              call.transcript.map((line) => (
                <div key={line.id} className={`rounded-xl px-3 py-2 text-xs ${line.role === 'user' ? 'ml-6 bg-brand/20 text-white' : 'mr-6 bg-white/[0.05] text-subtle-light'}`}>
                  <span className="mb-0.5 block text-3xs font-semibold uppercase text-subtle-dim">{line.role === 'user' ? 'You' : 'FlexCrew'}</span>
                  {line.text}
                </div>
              ))
            )}
          </div>
          <form onSubmit={submitTyped} className="flex items-center gap-2 border-t border-white/[0.06] p-3">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Type while speaking…"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-surface-input px-3 py-2 text-xs text-white outline-none focus:border-brand"
            />
            <button type="submit" disabled={!draft.trim()} aria-label="Send typed message"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-brand text-brand-on disabled:opacity-40">
              <ArrowUp className="h-4 w-4" />
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
