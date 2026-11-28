import type { StreamDelta } from '../../../src/services/flexPilot/index.js';

/** Small seeded PRNG (mulberry32), so a test sees the same order every run. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `text` cut into positioned chunks the way a bad transport hands them over:
 * about one chunk in four delivered twice, neighbours swapped, a late copy of
 * an early chunk, and with `restartAfter` the reply started over (attempt 1)
 * after that many chunks, like a reconnect or a retried turn.
 */
export function unreliableChunks(text: string, size: number, seed: number, restartAfter?: number): StreamDelta[] {
  const random = seededRandom(seed);
  const parts: StreamDelta[] = [];
  for (let i = 0; i < text.length; i += size) parts.push({ text: text.slice(i, i + size), offset: i, attempt: 0 });
  let out: StreamDelta[] = [];
  for (const part of parts) {
    out.push(part);
    if (random() < 0.25) out.push({ ...part });
  }
  for (let i = 0; i + 1 < out.length; i += 3) {
    if (random() < 0.5) [out[i], out[i + 1]] = [out[i + 1], out[i]];
  }
  if (parts.length > 2) {
    const early = parts[Math.floor(random() * Math.floor(parts.length / 2))];
    out.splice(out.length - 1, 0, { ...early });
  }
  if (restartAfter !== undefined) out = [...out.slice(0, restartAfter), ...parts.map((p) => ({ ...p, attempt: 1 }))];
  return out;
}
