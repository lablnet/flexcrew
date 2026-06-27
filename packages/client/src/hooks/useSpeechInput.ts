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

export function useSpeechInput({ onTranscript, lang = 'en-US', adapter }: UseSpeechInputOptions) {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(() => Boolean(adapter?.supported ?? getSpeechRecognition()));

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const adapterRef = useRef(adapter);
  adapterRef.current = adapter;

  useEffect(() => {
    setSupported(Boolean(adapter ? adapter.supported : getSpeechRecognition()));
  }, [adapter]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      adapterRef.current?.abort?.();
    };
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const stop = useCallback(() => {
    setListening(false);
    setLevel(0);
    setInterimText('');
    if (adapterRef.current) {
      void adapterRef.current.stop();
      return;
    }
    recognitionRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    setError(null);
    setInterimText('');

    if (adapterRef.current) {
      if (!adapterRef.current.supported) {
        setError('Microphone capture is not available on this device.');
        return;
      }
      setListening(true);
      void Promise.resolve(
        adapterRef.current.start({
          onTranscript: (text, isFinal) => {
            if (isFinal) {
              setInterimText('');
              onTranscriptRef.current(text, true);
            } else {
              setInterimText(text);
              onTranscriptRef.current(text, false);
            }
          },
          onLevel: (v) => setLevel(v),
          onTranscribing: (busy) => setTranscribing(busy),
          onError: (msg) => {
            setError(msg);
            setListening(false);
            setTranscribing(false);
            setLevel(0);
            setInterimText('');
          },
          onEnd: () => {
            setListening(false);
            setLevel(0);
            setInterimText('');
          },
        })
      ).catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Could not start dictation.');
        setListening(false);
        setTranscribing(false);
        setLevel(0);
      });
      return;
    }

    const Ctor = getSpeechRecognition();
    if (!Ctor) return;

    if (recognitionRef.current) {
      recognitionRef.current.abort();
    }

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = lang;

    recognition.onresult = (event) => {
      let interim = '';
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]!;
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          finalText += transcript;
        } else {
          interim += transcript;
        }
      }
      if (finalText) {
        setInterimText('');
        onTranscriptRef.current(finalText.trim(), true);
      } else if (interim) {
        setInterimText(interim.trim());
        onTranscriptRef.current(interim.trim(), false);
      }
    };

    recognition.onerror = (event) => {
      const code = event?.error || 'unknown';
      setError(
        code === 'network'
          ? 'Browser speech service is unavailable here. Configure OpenAI or Gemini in Settings for desktop dictation.'
          : code === 'not-allowed'
            ? 'Microphone permission was denied.'
            : `Dictation error (${code}).`
      );
      setListening(false);
      setInterimText('');
    };

    recognition.onend = () => {
      setListening(false);
      setInterimText('');
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }, [lang]);

  const toggle = useCallback(() => {
    if (listening) stop();
    else start();
  }, [listening, start, stop]);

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
    toggle,
  };
}
