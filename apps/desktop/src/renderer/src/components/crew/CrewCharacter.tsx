import type { CrewCharacterId } from '@flexcrew/core/services/crew/index.js';
import type { PresenceMood } from '@flexcrew/core/services/voice/index.js';
import { cn } from '@lablnet/ui';

interface CrewCharacterProps {
  character: CrewCharacterId;
  mood: PresenceMood;
  /** 0..1 normalized live mic or output audio level. */
  audioLevel?: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  customAvatarDataUrl?: string;
  className?: string;
}

const SIZE_PX = {
  sm: 'h-9 w-9',
  md: 'h-16 w-16',
  lg: 'h-24 w-24',
  xl: 'h-44 w-44',
} as const;

const MOOD_TONE: Record<PresenceMood, string> = {
  idle: 'text-brand-lighter',
  listening: 'text-emerald-400',
  thinking: 'text-brand-lighter',
  tool_running: 'text-indigo-300',
  awaiting_approval: 'text-amber-400',
  speaking: 'text-brand-light',
  done: 'text-emerald-300',
  error: 'text-rose-400',
};

const MOOD_GLOW: Record<PresenceMood, string> = {
  idle: 'bg-brand/15',
  listening: 'bg-emerald-500/20',
  thinking: 'bg-brand/25',
  tool_running: 'bg-indigo-500/25',
  awaiting_approval: 'bg-amber-500/30',
  speaking: 'bg-brand/30',
  done: 'bg-emerald-400/25',
  error: 'bg-rose-400/25',
};

/**
 * Purely presentational animated Crew companion character (theme-aware SVG / custom image).
 * Shared across the floating Desktop Crew window, Interactive Call view, and Settings picker.
 */
export function CrewCharacter({
  character,
  mood,
  audioLevel = 0,
  size = 'lg',
  customAvatarDataUrl,
  className,
}: CrewCharacterProps) {
  const clampedLevel = Math.max(0, Math.min(1, audioLevel));
  const ringScale = 1 + clampedLevel * 0.24;
  const mouthOpen = mood === 'speaking' ? 3 + clampedLevel * 7 : mood === 'listening' ? 2.5 : 0;
  const happy = mood === 'done' || mood === 'speaking';
  const alert = mood === 'awaiting_approval' || mood === 'error';
  const spinning = mood === 'thinking' || mood === 'tool_running';

  return (
    <div
      className={cn(
        'relative inline-flex items-center justify-center select-none',
        SIZE_PX[size],
        MOOD_TONE[mood],
        mood === 'idle' && 'animate-crew-float',
        className
      )}
    >
      {/* Audio-reactive outer aura */}
      <div
        className={cn(
          'pointer-events-none absolute inset-0 rounded-full blur-xl transition-transform duration-150',
          MOOD_GLOW[mood],
          mood === 'idle' && 'animate-pulse-subtle',
          alert && 'animate-pulse'
        )}
        style={{ transform: `scale(${ringScale.toFixed(3)})` }}
      />

      {/* Orbiting activity ring while thinking / running tools */}
      {spinning && (
        <div
          className="pointer-events-none absolute -inset-1 rounded-full border-2 border-transparent border-t-current border-r-current/40 animate-spin"
          style={{ animationDuration: '1.6s' }}
        />
      )}

      {character === 'custom' && customAvatarDataUrl ? (
        <div
          className={cn(
            'relative h-full w-full overflow-hidden rounded-full border-2 border-current/50 bg-surface-elevated shadow-lg transition-transform duration-150',
            mood === 'awaiting_approval' && 'animate-bounce'
          )}
          style={{ transform: `scale(${(1 + clampedLevel * 0.08).toFixed(3)})` }}
        >
          <img
            src={customAvatarDataUrl}
            alt="Custom Crew avatar"
            className="h-full w-full object-cover"
            draggable={false}
          />
        </div>
      ) : character === 'spark' ? (
        <svg viewBox="0 0 120 120" className="relative h-full w-full overflow-visible drop-shadow-lg">
          <defs>
            <radialGradient id="spark-core" cx="38%" cy="32%" r="68%">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.95" />
              <stop offset="55%" stopColor="currentColor" stopOpacity="0.55" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.18" />
            </radialGradient>
          </defs>
          <circle
            cx="60"
            cy="60"
            r={44 + clampedLevel * 6}
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.28"
            strokeWidth="2"
          />
          <circle cx="60" cy="60" r={36 + clampedLevel * 5} fill="url(#spark-core)" />
          <circle cx="48" cy="46" r="10" fill="currentColor" fillOpacity="0.35" />
          {/* Expressive subtle waveform bars inside orb when speaking or listening */}
          {(mood === 'listening' || mood === 'speaking') && (
            <g fill="currentColor" fillOpacity="0.95">
              {[-14, -7, 0, 7, 14].map((dx, idx) => {
                const factor = idx === 2 ? 1 : idx === 1 || idx === 3 ? 0.72 : 0.45;
                const h = 6 + clampedLevel * 22 * factor;
                return (
                  <rect
                    key={dx}
                    x={60 + dx - 2}
                    y={60 - h / 2}
                    width="4"
                    height={h}
                    rx="2"
                  />
                );
              })}
            </g>
          )}
        </svg>
      ) : character === 'bolt' ? (
        <svg
          viewBox="0 0 120 120"
          className={cn(
            'relative h-full w-full overflow-visible drop-shadow-lg transition-transform duration-150',
            mood === 'awaiting_approval' && 'animate-bounce'
          )}
          style={{ transform: `scale(${(1 + clampedLevel * 0.06).toFixed(3)})` }}
        >
          {/* Antenna */}
          <line x1="60" y1="14" x2="60" y2="28" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
          <circle cx="60" cy="12" r={4 + clampedLevel * 3} fill="currentColor" />
          {/* Head chassis */}
          <rect x="22" y="28" width="76" height="66" rx="22" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="3.5" />
          {/* Visor */}
          <rect x="32" y="42" width="56" height="34" rx="12" fill="currentColor" fillOpacity="0.16" />
          {/* Eyes */}
          {happy ? (
            <>
              <path d="M41 58 Q47 51 53 58" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M67 58 Q73 51 79 58" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
            </>
          ) : (
            <g className={mood === 'idle' ? 'animate-crew-blink' : undefined}>
              <circle cx="47" cy="57" r={alert ? 5.5 : 4.5} fill="currentColor" />
              <circle cx="73" cy="57" r={alert ? 5.5 : 4.5} fill="currentColor" />
            </g>
          )}
          {/* Mouth / audio visualizer */}
          {mouthOpen > 0 ? (
            <rect x="49" y={80 - mouthOpen / 2} width="22" height={Math.max(4, mouthOpen)} rx="3" fill="currentColor" />
          ) : (
            <path d="M48 82 Q60 88 72 82" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          )}
          {/* Side ears */}
          <rect x="13" y="48" width="7" height="24" rx="3.5" fill="currentColor" fillOpacity="0.7" />
          <rect x="100" y="48" width="7" height="24" rx="3.5" fill="currentColor" fillOpacity="0.7" />
        </svg>
      ) : character === 'hoot' ? (
        <svg
          viewBox="0 0 120 120"
          className={cn(
            'relative h-full w-full overflow-visible drop-shadow-lg transition-transform duration-150',
            mood === 'awaiting_approval' && 'animate-bounce'
          )}
          style={{ transform: `scale(${(1 + clampedLevel * 0.06).toFixed(3)})` }}
        >
          {/* Ear tufts */}
          <path d="M28 42 L22 20 L44 32 Z" fill="currentColor" fillOpacity="0.55" />
          <path d="M92 42 L98 20 L76 32 Z" fill="currentColor" fillOpacity="0.55" />
          {/* Owl body */}
          <ellipse cx="60" cy="64" rx="38" ry="40" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="3.5" />
          {/* Eye rings */}
          <circle cx="45" cy="56" r="13" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="2.5" />
          <circle cx="75" cy="56" r="13" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="2.5" />
          {/* Pupils */}
          <circle cx="45" cy="56" r={alert ? 6 : 5} fill="currentColor" />
          <circle cx="75" cy="56" r={alert ? 6 : 5} fill="currentColor" />
          {/* Beak */}
          <path
            d={`M54 68 L66 68 L60 ${77 + mouthOpen * 0.6} Z`}
            fill="currentColor"
          />
          {/* Belly feather arcs */}
          <path d="M46 88 Q60 94 74 88" fill="none" stroke="currentColor" strokeOpacity="0.55" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      ) : (
        /* Sprout desktop critter */
        <svg
          viewBox="0 0 120 120"
          className={cn(
            'relative h-full w-full overflow-visible drop-shadow-lg transition-transform duration-150',
            mood === 'awaiting_approval' && 'animate-bounce'
          )}
          style={{ transform: `scale(${(1 + clampedLevel * 0.07).toFixed(3)})` }}
        >
          {/* Sprout leaf stem */}
          <path d="M60 32 Q60 18 72 14 Q74 26 60 28" fill="currentColor" fillOpacity="0.8" />
          <path d="M60 32 Q58 20 46 18 Q48 28 60 29" fill="currentColor" fillOpacity="0.5" />
          {/* Plump critter silhouette */}
          <path
            d="M26 70 C26 42 40 32 60 32 C80 32 94 42 94 70 C94 92 80 100 60 100 C40 100 26 92 26 70 Z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="3.5"
          />
          {/* Eyes */}
          {happy ? (
            <>
              <path d="M41 62 Q46 56 51 62" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M69 62 Q74 56 79 62" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
            </>
          ) : (
            <>
              <circle cx="46" cy="61" r="4.8" fill="currentColor" />
              <circle cx="74" cy="61" r="4.8" fill="currentColor" />
            </>
          )}
          {/* Blush cheeks */}
          <ellipse cx="36" cy="70" rx="5" ry="3" fill="currentColor" fillOpacity="0.25" />
          <ellipse cx="84" cy="70" rx="5" ry="3" fill="currentColor" fillOpacity="0.25" />
          {/* Mouth */}
          {mouthOpen > 0 ? (
            <ellipse cx="60" cy="74" rx="7" ry={Math.max(3, mouthOpen * 0.7)} fill="currentColor" />
          ) : (
            <path d="M52 74 Q60 81 68 74" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          )}
        </svg>
      )}

      {/* Approval / Done indicator badges */}
      {mood === 'awaiting_approval' && (
        <span
          aria-label="Approval needed"
          className="absolute -right-0.5 -top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-[11px] font-bold text-surface-canvas shadow"
        >
          !
        </span>
      )}
      {mood === 'done' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-1 -top-1 h-3 w-3 rounded-full bg-emerald-400 animate-ping"
        />
      )}
    </div>
  );
}
