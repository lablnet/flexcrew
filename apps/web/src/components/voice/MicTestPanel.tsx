import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

/** Live browser microphone level tester for Settings → Voice. */
export function MicTestPanel() {
  const [testing, setTesting] = useState(false);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (rafRef.current !== null) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLevel(0);
    setTesting(false);
  }, []);

  useEffect(() => () => stop(), [stop]);

  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = new AudioContext();
      ctxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      setTesting(true);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) sum += data[i];
        setLevel(Math.min(100, Math.round((sum / (data.length * 140)) * 100)));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Microphone permission denied');
    }
  };

  return (
    <div className="space-y-3 py-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="m-0 text-sm font-medium text-white">Microphone test</p>
          <p className="m-0 mt-0.5 text-xs text-muted-foreground">Verify your browser microphone input before starting a voice call.</p>
        </div>
        <button
          type="button"
          onClick={testing ? stop : () => void start()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10"
        >
          {testing ? <><Square className="h-3.5 w-3.5 fill-current" /> Stop</> : <><Mic className="h-3.5 w-3.5" /> Test mic</>}
        </button>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-brand transition-[width] duration-75" style={{ width: `${level}%` }} />
      </div>
      {error && <p role="alert" className="m-0 text-xs text-red-300">{error}</p>}
    </div>
  );
}
