import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex: number;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

/** Callbacks pushed from a pluggable DictationAdapter (e.g. Electron host STT). */
export interface DictationCallbacks {
  onTranscript: (text: string, isFinal: boolean) => void;
  onLevel?: (level: number) => void;
  onTranscribing?: (busy: boolean) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}

/**
 * Pluggable speech-to-text backend adapter.
 * Electron uses real audio capture + host STT instead of Chromium's broken Web Speech API.
 *
 * Contract: `stop()` and `abort()` also cancel a `start()` that is still acquiring the
 * microphone. `stop()` resolves only after every final transcript of the session has been
 * delivered through the callbacks captured by that session's `start()`; `abort()` discards them.
 */
export interface DictationAdapter {
  readonly supported: boolean;
  start: (callbacks: DictationCallbacks) => Promise<void> | void;
  stop: () => Promise<void> | void;
  abort?: () => void;
}

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface UseSpeechInputOptions {
  onTranscript: (text: string, isFinal: boolean) => void;
  lang?: string;
  adapter?: DictationAdapter | null;
}

/** One start() call. Final transcripts are delivered unless the session was aborted. */
interface SpeechSession {
  readonly id: number;
  aborted: boolean;
}

/** Longest wait for Web Speech to deliver its last result after stop(). */
const WEB_SPEECH_STOP_TIMEOUT_MS = 1500;

/**
 * Dictation state machine over a pluggable adapter (Electron host STT) or Web Speech.
 *
 * - Each start() opens a session; UI state (listening/level/errors) only follows the newest
 *   session, while final transcripts of a session that is merely stopping still land.
 * - stop() is idempotent and resolves once the backend has delivered every final transcript,
 *   so callers can `await stop()` before reading or sending the composed text.
 * - abort() discards pending results (used on unmount).
 */
export function useSpeechInput({ onTranscript, lang = 'en-US', adapter }: UseSpeechInputOptions) {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(() => Boolean(adapter?.supported ?? getSpeechRecognition()));

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recognitionEndRef = useRef<(() => void) | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;
  const adapterRef = useRef(adapter);
  adapterRef.current = adapter;

  const sessionRef = useRef<SpeechSession>({ id: 0, aborted: true });
  const listeningRef = useRef(false);
  const stopPromiseRef = useRef<Promise<void> | null>(null);

  const isCurrent = (session: SpeechSession) => sessionRef.current === session && !session.aborted;

  const resetUi = useCallback(() => {
    listeningRef.current = false;
    setListening(false);
    setLevel(0);
    setInterimText('');
  }, []);

  useEffect(() => {
    setSupported(Boolean(adapter ? adapter.supported : getSpeechRecognition()));
  }, [adapter]);

  const abort = useCallback(() => {
    sessionRef.current.aborted = true;
    stopPromiseRef.current = null;
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    recognitionEndRef.current?.();
    adapterRef.current?.abort?.();
    resetUi();
    setTranscribing(false);
  }, [resetUi]);

  useEffect(() => abort, [abort]);

  const clearError = useCallback(() => setError(null), []);

  const stop = useCallback((): Promise<void> => {
    if (stopPromiseRef.current) return stopPromiseRef.current;
    if (!listeningRef.current) return Promise.resolve();
    const session = sessionRef.current;
    resetUi();

    let pending: Promise<void>;
    if (adapterRef.current) {
      pending = Promise.resolve(adapterRef.current.stop());
    } else {
      const recognition = recognitionRef.current;
      pending = new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, WEB_SPEECH_STOP_TIMEOUT_MS);
        recognitionEndRef.current = () => {
          clearTimeout(timer);
          recognitionEndRef.current = null;
          resolve();
        };
        if (recognition) recognition.stop();
        else recognitionEndRef.current();
      });
    }

    const settled: Promise<void> = pending
      .catch((e: unknown) => {
        if (isCurrent(session)) setError(e instanceof Error ? e.message : 'Could not stop dictation.');
      })
      .finally(() => {
        if (stopPromiseRef.current === settled) stopPromiseRef.current = null;
        if (sessionRef.current === session) setTranscribing(false);
      });
    stopPromiseRef.current = settled;
    return settled;
  }, [resetUi]);

  const start = useCallback(() => {
    setError(null);
    setInterimText('');
    const session: SpeechSession = { id: sessionRef.current.id + 1, aborted: false };
    sessionRef.current = session;

    const currentAdapter = adapterRef.current;
    if (currentAdapter) {
      if (!currentAdapter.supported) {
        setError('Microphone capture is not available on this device.');
        return;
      }
      listeningRef.current = true;
      setListening(true);
      void Promise.resolve(
        currentAdapter.start({
          onTranscript: (text, isFinal) => {
            if (session.aborted) return;
            if (isFinal) {
              if (isCurrent(session)) setInterimText('');
              onTranscriptRef.current(text, true);
            } else if (isCurrent(session)) {
              setInterimText(text);
              onTranscriptRef.current(text, false);
            }
          },
          onLevel: (v) => {
            if (isCurrent(session) && listeningRef.current) setLevel(v);
          },
          onTranscribing: (busy) => {
            if (isCurrent(session)) setTranscribing(busy);
          },
          onError: (msg) => {
            if (!isCurrent(session)) return;
            setError(msg);
            resetUi();
            setTranscribing(false);
          },
          onEnd: () => {
            if (!isCurrent(session)) return;
            resetUi();
            setTranscribing(false);
          },
        })
      ).catch((e: unknown) => {
        if (!isCurrent(session)) return;
        setError(e instanceof Error ? e.message : 'Could not start dictation.');
        resetUi();
        setTranscribing(false);
      });
      return;
    }

    const Ctor = getSpeechRecognition();
    if (!Ctor) return;
    recognitionRef.current?.abort();

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = lang;

    recognition.onresult = (event) => {
      if (session.aborted) return;
      let interim = '';
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]!;
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) finalText += transcript;
        else interim += transcript;
      }
      if (finalText) {
        if (isCurrent(session)) setInterimText('');
        onTranscriptRef.current(finalText.trim(), true);
      } else if (interim && isCurrent(session)) {
        setInterimText(interim.trim());
        onTranscriptRef.current(interim.trim(), false);
      }
    };

    recognition.onerror = (event) => {
      if (!isCurrent(session)) return;
      const code = event?.error || 'unknown';
      setError(
        code === 'network'
          ? 'Browser speech service is unavailable here. Configure OpenAI or Gemini in Settings for desktop dictation.'
          : code === 'not-allowed'
            ? 'Microphone permission was denied.'
            : `Dictation error (${code}).`
      );
      resetUi();
    };

    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      recognitionEndRef.current?.();
      if (isCurrent(session)) resetUi();
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      listeningRef.current = true;
      setListening(true);
    } catch {
      resetUi();
    }
  }, [lang, resetUi]);

  const toggle = useCallback(() => {
    if (listeningRef.current) void stop();
    else start();
  }, [start, stop]);

  return {
    listening,
    transcribing,
    supported,
    interimText,
    level,
    error,
    clearError,
    start,
    stop,
    abort,
    toggle,
  };
}
