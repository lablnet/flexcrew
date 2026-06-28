import { Hand, Maximize2, Mic, MicOff, Monitor, PhoneOff, Video, VideoOff } from 'lucide-react';
import type { CrewCharacterId } from '@flexcrew/core/services/crew/index.js';
import type { PresenceMood } from '@flexcrew/core/services/voice/index.js';
import { cn } from '@lablnet/ui';
import type { LevelStore } from '../../lib/voice/levelStore.js';
import { LiveCrewCharacter } from './CallLevelViews.js';

interface CompactCallBarProps {
  character: CrewCharacterId;
  customAvatarDataUrl?: string;
  mood: PresenceMood;
  levels: LevelStore;
  badgeLabel: string;
  statusText: string;
  micMuted: boolean;
  cameraEnabled: boolean;
  screenShareEnabled: boolean;
  onToggleMute: () => void;
  /** Show the Interrupt button (FlexCrew is answering in a chat-model call). */
  canInterrupt: boolean;
  onInterrupt: () => void;
  onToggleCamera: () => void;
  onToggleScreen: () => void;
  onExpand: () => void;
  onEndCall: () => void;
}

/**
 * Slim floating bar shown when a voice call is minimized so the user can keep
 * inspecting code diffs, diagrams, or canvases while staying on the call.
 */
export function CompactCallBar({
  character,
  customAvatarDataUrl,
  mood,
  levels,
  badgeLabel,
  statusText,
  micMuted,
  cameraEnabled,
  screenShareEnabled,
  onToggleMute,
  canInterrupt,
  onInterrupt,
  onToggleCamera,
  onToggleScreen,
  onExpand,
  onEndCall,
}: CompactCallBarProps) {
  return (
    <div
      role="region"
      aria-label="Active voice call bar"
      className="fixed bottom-5 right-5 z-40 flex items-center gap-3 rounded-full border border-white/15 bg-surface-elevated/95 py-2 pl-2.5 pr-3 shadow-2xl backdrop-blur-md"
    >
      <button
        type="button"
        onClick={onExpand}
        className="flex items-center gap-2.5 border-0 bg-transparent p-0 text-left cursor-pointer"
        title="Expand call view"
      >
        <LiveCrewCharacter
          character={character}
          customAvatarDataUrl={customAvatarDataUrl}
          mood={mood}
          levels={levels}
          size="sm"
        />
        <div className="min-w-0 max-w-[190px]">
          <div className="truncate text-xs font-semibold text-white">{badgeLabel}</div>
          <div className="truncate text-[11px] text-subtle">{statusText}</div>
        </div>
      </button>

      <div className="flex items-center gap-1.5">
        {canInterrupt && (
          <button
            type="button"
            onClick={onInterrupt}
            title="Stop FlexCrew and talk"
            className="inline-flex h-8 items-center gap-1 rounded-full border-0 bg-white/[0.12] px-3 text-[11px] font-medium text-white hover:bg-white/[0.2] cursor-pointer transition"
          >
            <Hand className="h-3.5 w-3.5" />
            Interrupt
          </button>
        )}
        <button
          type="button"
          onClick={onToggleMute}
          title={micMuted ? 'Unmute mic' : 'Mute mic'}
          className={cn(
            'grid h-8 w-8 place-items-center rounded-full border-0 cursor-pointer transition',
            micMuted ? 'bg-red-500/20 text-red-300' : 'bg-white/[0.08] text-white hover:bg-white/[0.14]'
          )}
        >
          {micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleCamera}
          title={cameraEnabled ? 'Turn off camera' : 'Share camera'}
          className={cn(
            'grid h-8 w-8 place-items-center rounded-full border-0 cursor-pointer transition',
            cameraEnabled ? 'bg-brand text-brand-on' : 'bg-white/[0.08] text-subtle hover:text-white'
          )}
        >
          {cameraEnabled ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleScreen}
          title={screenShareEnabled ? 'Stop sharing screen' : 'Share screen'}
          className={cn(
            'grid h-8 w-8 place-items-center rounded-full border-0 cursor-pointer transition',
            screenShareEnabled ? 'bg-brand text-brand-on' : 'bg-white/[0.08] text-subtle hover:text-white'
          )}
        >
          <Monitor className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onExpand}
          title="Expand call view"
          className="grid h-8 w-8 place-items-center rounded-full border-0 bg-white/[0.08] text-subtle hover:text-white cursor-pointer transition"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onEndCall}
          title="End call"
          className="grid h-8 w-8 place-items-center rounded-full border-0 bg-red-500 text-solid hover:bg-red-600 cursor-pointer transition"
        >
          <PhoneOff className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
