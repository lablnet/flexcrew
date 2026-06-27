import { useEffect, useMemo, useRef } from 'react';
import type { VoiceCallPhase } from '@flexcrew/core/services/voice/index.js';
import type { VoicePresencePatch } from '../../../shared/types/voice.js';
import type { LevelStore } from '../lib/voice/levelStore.js';
import { createPatchThrottle } from '../lib/voice/trailingThrottle.js';

/** Presence updates per second sent to the host bus (drives the floating Desktop Crew). */
const PRESENCE_INTERVAL_MS = 100;

const IDLE_CALL_PATCH: VoicePresencePatch = {
  callActive: false,
  callPhase: 'idle',
  callStatusText: 'Ready',
  micMuted: false,
  cameraEnabled: false,
  screenShareEnabled: false,
  inputLevel: 0,
  outputLevel: 0,
  hasError: false,
};

export interface CallPresenceInput {
  open: boolean;
  phase: VoiceCallPhase;
  statusText: string;
  micMuted: boolean;
  cameraEnabled: boolean;
  screenShareEnabled: boolean;
  levels: LevelStore;
}

/**
 * Mirror live call state into the host presence bus at ≤10 Hz in every phase, always
 * delivering the trailing value. Levels are read straight from the level store, so level
 * ticks never re-render React. When the call closes, pending updates are replaced by an
 * immediate idle patch.
 */
export function useCallPresenceSync({
  open,
  phase,
  statusText,
  micMuted,
  cameraEnabled,
  screenShareEnabled,
  levels,
}: CallPresenceInput): void {
  const throttle = useMemo(
    () =>
      createPatchThrottle<VoicePresencePatch>(PRESENCE_INTERVAL_MS, (patch) => {
        void window.agentApi.updateVoicePresence?.(patch)?.catch(() => {});
      }),
    []
  );
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      throttle.push({ callActive: true, callPhase: phase, callStatusText: statusText, micMuted, cameraEnabled, screenShareEnabled, hasError: phase === 'error' });
    } else if (wasOpen.current) {
      wasOpen.current = false;
      throttle.cancel();
      throttle.flush(IDLE_CALL_PATCH);
    }
  }, [open, phase, statusText, micMuted, cameraEnabled, screenShareEnabled, throttle]);

  useEffect(() => {
    if (!open) return;
    return levels.subscribe(() => {
      const { input, output } = levels.getSnapshot();
      throttle.push({ inputLevel: input, outputLevel: output });
    });
  }, [open, levels, throttle]);

  useEffect(
    () => () => {
      throttle.cancel();
      if (wasOpen.current) throttle.flush(IDLE_CALL_PATCH);
    },
    [throttle]
  );
}
