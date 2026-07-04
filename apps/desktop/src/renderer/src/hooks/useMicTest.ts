import { useCallback, useEffect, useRef, useState } from 'react';
import type { DictationAdapter } from '@flexcrew/client/hooks/useSpeechInput.js';
import { createElectronDictationAdapter } from './useDesktopDictation.js';
import { MIC_TEST_IDLE, MIC_TEST_MAX_MS, micTestMessage, type MicTestState } from '../lib/voice/micTest.js';

/** Level bar updates at most this often, so the settings page doesn't re-render at audio rate. */
const LEVEL_INTERVAL_MS = 80;

/**
 * Headless "Test microphone" for Settings → Voice. It records with the same pipeline as dictation
 * (the chosen microphone, the saved speech-to-text service and language), stops after the first
 * phrase or after a few seconds, and reports what was heard.
 */
export function useMicTest(deviceId: string) {
  const [state, setState] = useState<MicTestState>(MIC_TEST_IDLE);
  const [level, setLevel] = useState(0);
  const adapterRef = useRef<DictationAdapter | null>(null);
  const timerRef = useRef<number | null>(null);
  const runRef = useRef(0);

  const clearTimer = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  /** Stop listening and let any phrase already recorded finish transcribing. */
  const finish = useCallback(async (run: number) => {
    clearTimer();
    const adapter = adapterRef.current;
    if (!adapter) return;
    await adapter.stop();
    if (run !== runRef.current) return;
    adapterRef.current = null;
    setLevel(0);
    // Nothing heard by the time everything is delivered: say so.
    setState((prev) => (prev.phase === 'heard' || prev.phase === 'error' ? prev : { ...prev, phase: 'silent' }));
  }, []);

  const start = useCallback(async () => {
    if (!window.agentApi?.transcribeAudio) return;
    const run = ++runRef.current;
    adapterRef.current?.abort?.();
    let lastLevelAt = 0;
    setState({ ...MIC_TEST_IDLE, phase: 'listening' });
    const adapter = createElectronDictationAdapter({
      transcribeAudio: (input) => window.agentApi.transcribeAudio(input),
      deviceId: deviceId || undefined,
    });
    adapterRef.current = adapter;
    timerRef.current = window.setTimeout(() => void finish(run), MIC_TEST_MAX_MS);
    try {
      await adapter.start({
        onLevel: (value) => {
          if (run !== runRef.current) return;
          setState((prev) => (value > prev.peakLevel ? { ...prev, peakLevel: value } : prev));
          const now = performance.now();
          if (now - lastLevelAt >= LEVEL_INTERVAL_MS) {
            lastLevelAt = now;
            setLevel(value);
          }
        },
        onTranscribing: (busy) => {
          if (run !== runRef.current || !busy) return;
          setState((prev) => (prev.phase === 'listening' ? { ...prev, phase: 'transcribing' } : prev));
        },
        onTranscript: (text, isFinal) => {
          if (run !== runRef.current || !isFinal || !text.trim()) return;
          setState((prev) => ({ ...prev, phase: 'heard', heard: prev.heard ? `${prev.heard} ${text.trim()}` : text.trim() }));
          // One phrase is enough to prove it works.
          void finish(run);
        },
        onError: (message) => {
          if (run !== runRef.current) return;
          clearTimer();
          setState((prev) => ({ ...prev, phase: 'error', error: message }));
        },
      });
    } catch (e: unknown) {
      if (run !== runRef.current) return;
      clearTimer();
      setState((prev) => ({ ...prev, phase: 'error', error: e instanceof Error ? e.message : String(e) }));
    }
  }, [deviceId, finish]);

  const stop = useCallback(() => void finish(runRef.current), [finish]);

  // Release the microphone when leaving the page or switching microphones mid-test.
  useEffect(() => () => {
    runRef.current++;
    clearTimer();
    adapterRef.current?.abort?.();
    adapterRef.current = null;
    setState(MIC_TEST_IDLE);
    setLevel(0);
  }, [deviceId]);

  const running = state.phase === 'listening' || state.phase === 'transcribing';
  return {
    running,
    /** Live input level for the bar, 0..100. */
    levelPercent: Math.round(Math.min(1, Math.max(0, level)) * 100),
    message: micTestMessage(state),
    start: () => void start(),
    stop,
  };
}
