import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useVoiceCallLauncher } from '../contexts/VoiceCallContext.js';
import { getReadAloudPlayer, type ReadAloudStatus } from '../lib/voice/readAloud.js';

/**
 * Read-aloud state for one chat message. Only one message plays at a time; it is unavailable during
 * a voice call (the call is already speaking) and stops if a call starts.
 */
export function useReadAloud(text: string) {
  const player = getReadAloudPlayer();
  const snapshot = useSyncExternalStore(player.subscribe, player.getSnapshot);
  const { callOpen } = useVoiceCallLauncher();
  // The message text identifies it; identical replies share state, which is harmless.
  const key = text;
  const isActive = snapshot.activeKey === key;
  const status: ReadAloudStatus = isActive ? snapshot.status : 'idle';
  const error = snapshot.error?.key === key ? snapshot.error.message : '';

  useEffect(() => {
    if (callOpen && isActive) player.stop();
  }, [callOpen, isActive, player]);

  // Stop when this message leaves the screen (switching chats) so audio doesn't keep playing unseen.
  useEffect(() => () => {
    if (player.getSnapshot().activeKey === key) player.stop();
  }, [player, key]);

  const toggle = useCallback(() => player.toggle(key, text), [player, key, text]);

  const title = callOpen
    ? 'Not available during a voice call'
    : error
      ? `Couldn’t read aloud: ${error}`
      : status === 'idle' ? 'Read this reply out loud' : 'Stop reading';

  return { status, error, disabled: callOpen, title, toggle };
}
