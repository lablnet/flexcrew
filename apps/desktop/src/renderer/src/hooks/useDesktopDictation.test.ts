import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mic = vi.hoisted(() => ({ feed: null as ((samples: Float32Array, rate: number) => void) | null }));
vi.mock('../lib/voice/audioCaptureWorklet.js', () => ({
  startAudioCapture: async (_stream: unknown, onSamples: (samples: Float32Array, rate: number) => void) => {
    mic.feed = onSamples;
    return { dispose: () => undefined };
  },
}));

const { createElectronDictationAdapter } = await import('./useDesktopDictation.js');

/** 100 ms of 16 kHz audio at `amplitude`. */
const chunk = (amplitude: number) => new Float32Array(1600).fill(amplitude);
const LOUD = 0.1;
const QUIET = 0.0001;

describe('one-request dictation', () => {
  let now = 0;
  beforeEach(() => {
    now = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => undefined }] }) } });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function session(transcribe: (samples: number) => Promise<string>) {
    const calls: number[] = [];
    const adapter = createElectronDictationAdapter({
      oneRequest: true,
      transcribeAudio: async (input) => {
        const samples = (atob(input.audioBase64).length - 44) / 2;
        calls.push(samples);
        return { text: await transcribe(samples) } as never;
      },
    });
    const finals: string[] = [];
    const shown: string[] = [];
    let ended = false;
    await adapter.start({ onTranscript: (text, final) => void (final ? finals.push(text) : shown.push(text)), onEnd: () => void (ended = true) });
    const play = (amplitude: number, ms: number) => {
      for (let t = 0; t < ms; t += 100) {
        now += 100;
        mic.feed!(chunk(amplitude), 16_000);
      }
    };
    return { calls, finals, shown, play, ended: () => ended, adapter };
  }

  it('ends by itself after one request and uses the transcript started in the pause', async () => {
    const s = await session(async () => 'open notes');
    s.play(QUIET, 300);
    s.play(LOUD, 800);
    s.play(QUIET, 1200);
    await vi.waitFor(() => expect(s.ended()).toBe(true));
    expect(s.finals).toEqual(['open notes']);
    // Transcribed once: in the pause, not again at the end.
    expect(s.calls).toHaveLength(1);
  });

  it('drops the early transcript when the speaker goes on, and transcribes everything said', async () => {
    const s = await session(async (samples) => (samples > 20_000 ? 'open notes and make a note' : 'open notes'));
    s.play(QUIET, 300);
    s.play(LOUD, 800);
    s.play(QUIET, 400);
    s.play(LOUD, 600);
    s.play(QUIET, 1200);
    await vi.waitFor(() => expect(s.ended()).toBe(true));
    expect(s.finals).toEqual(['open notes and make a note']);
    expect(s.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('stops listening once the request ended, so later sound is ignored', async () => {
    const s = await session(async () => 'scroll down');
    s.play(QUIET, 300);
    s.play(LOUD, 800);
    s.play(QUIET, 1200);
    await vi.waitFor(() => expect(s.ended()).toBe(true));
    s.play(LOUD, 800);
    s.play(QUIET, 1200);
    expect(s.finals).toEqual(['scroll down']);
  });

  it('shows the words while a long request is said, and never after its final words', async () => {
    let slow: ((text: string) => void) | null = null;
    const sizes: number[] = [];
    const s = await session((samples) => {
      // The second partial is held until after the request ended.
      sizes.push(samples);
      if (sizes.length === 2) return new Promise((resolve) => (slow = resolve));
      return Promise.resolve(sizes.length > 2 ? 'open notes and make a note called ideas' : 'open notes');
    });
    s.play(QUIET, 300);
    s.play(LOUD, 2600);
    await vi.waitFor(() => expect(s.shown).toContain('open notes'));
    s.play(QUIET, 1200);
    await vi.waitFor(() => expect(s.ended()).toBe(true));
    expect(s.finals).toEqual(['open notes and make a note called ideas']);
    expect(slow).not.toBeNull();
    slow!('open notes and');
    await Promise.resolve();
    expect(s.shown).not.toContain('open notes and');
    expect(s.shown.at(-1)).toBe('Transcribing…');
  });
});
