import type { ComponentProps } from 'react';
import type { VoiceCallPhase } from '@flexcrew/core/services/voice/index.js';
import { cn } from '@lablnet/ui';
import { useCallLevels } from '../../hooks/useCallLevels.js';
import { selectAudioLevel, selectMeterView, type MeterTone } from '../../lib/voice/callView.js';
import type { LevelStore } from '../../lib/voice/levelStore.js';
import { CrewCharacter } from '../crews/CrewCharacter.js';

type LiveCrewCharacterProps = Omit<ComponentProps<typeof CrewCharacter>, 'audioLevel'> & { levels: LevelStore };

/** Crew orb/avatar animated by live call levels; the only re-render on each level tick. */
export function LiveCrewCharacter({ levels, ...props }: LiveCrewCharacterProps) {
  const live = useCallLevels(levels);
  return <CrewCharacter {...props} audioLevel={selectAudioLevel(live)} />;
}

const BAR_TONE: Record<MeterTone, string> = {
  speaking: 'bg-brand-lighter',
  muted: 'bg-rose-400/40',
  active: 'bg-emerald-400',
  idle: 'bg-white/25',
};

interface CallAudioMeterProps {
  levels: LevelStore;
  phase: VoiceCallPhase;
  micMuted: boolean;
  userSpeaking: boolean;
}

/** Live multi-bar microphone / agent-voice waveform. */
export function CallAudioMeter({ levels, phase, micMuted, userSpeaking }: CallAudioMeterProps) {
  const meter = selectMeterView(phase, micMuted, userSpeaking, useCallLevels(levels));
  return (
    <div
      aria-label="Live audio waveform"
      className="flex h-9 items-center justify-center gap-1.5 rounded-full border border-white/10 bg-surface-elevated/75 px-4 py-1.5 shadow-inner"
    >
      <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-subtle">{meter.label}</span>
      {meter.bars.map((height, idx) => (
        <span
          key={idx}
          className={cn('w-1 rounded-full transition-all duration-75', BAR_TONE[meter.tone])}
          style={{ height: `${height}px` }}
        />
      ))}
    </div>
  );
}
