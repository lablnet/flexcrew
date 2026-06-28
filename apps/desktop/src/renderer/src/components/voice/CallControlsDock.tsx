import { Captions, Mic, MicOff, Monitor, MonitorOff, PhoneOff, Video, VideoOff } from 'lucide-react';
import { cn } from '@lablnet/ui';

export interface CallControlsDockProps {
  micMuted: boolean;
  cameraEnabled: boolean;
  screenShareEnabled: boolean;
  captionsEnabled: boolean;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onToggleScreen: () => void;
  onToggleCaptions: () => void;
  onEndCall: () => void;
}

const ROUND_BUTTON = 'grid h-12 w-12 place-items-center rounded-full border-0 cursor-pointer transition';
const IDLE_TONE = 'bg-white/[0.08] text-white hover:bg-white/[0.15]';
const SHARING_TONE = 'bg-brand text-brand-on hover:bg-brand-light';

/** Bottom call dock: mute, camera, screen share, captions and end call, plus the shortcut hint. */
export function CallControlsDock({
  micMuted,
  cameraEnabled,
  screenShareEnabled,
  captionsEnabled,
  onToggleMute,
  onToggleCamera,
  onToggleScreen,
  onToggleCaptions,
  onEndCall,
}: CallControlsDockProps) {
  return (
    <footer className="flex flex-col items-center gap-2 pb-6 pt-3">
      <div className="flex items-center gap-3 rounded-full border border-white/10 bg-surface-elevated/90 px-4 py-2.5 shadow-2xl">
        <button
          type="button"
          onClick={onToggleMute}
          title={micMuted ? 'Unmute microphone' : 'Mute microphone'}
          className={cn(ROUND_BUTTON, micMuted ? 'bg-red-500/20 text-red-300 hover:bg-red-500/30' : IDLE_TONE)}
        >
          {micMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </button>

        <button
          type="button"
          onClick={onToggleCamera}
          title={cameraEnabled ? 'Turn off camera' : 'Share camera'}
          className={cn(ROUND_BUTTON, cameraEnabled ? SHARING_TONE : IDLE_TONE)}
        >
          {cameraEnabled ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
        </button>

        <button
          type="button"
          onClick={onToggleScreen}
          title={screenShareEnabled ? 'Stop sharing screen' : 'Share screen or window'}
          className={cn(ROUND_BUTTON, screenShareEnabled ? SHARING_TONE : IDLE_TONE)}
        >
          {screenShareEnabled ? <Monitor className="h-5 w-5" /> : <MonitorOff className="h-5 w-5" />}
        </button>

        <button
          type="button"
          onClick={onToggleCaptions}
          title={captionsEnabled ? 'Hide live captions' : 'Show live captions'}
          className={cn(
            ROUND_BUTTON,
            captionsEnabled ? 'bg-white/[0.14] text-white' : 'bg-white/[0.06] text-subtle hover:text-white'
          )}
        >
          <Captions className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={onEndCall}
          title="End call"
          className="grid h-12 w-14 place-items-center rounded-full border-0 bg-red-500 text-solid hover:bg-red-600 cursor-pointer transition"
        >
          <PhoneOff className="h-5 w-5" />
        </button>
      </div>
      <p className="m-0 text-[11px] text-subtle-dim">Press M to mute · Esc to dock while working</p>
    </footer>
  );
}
