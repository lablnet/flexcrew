/**
 * Canvas-based camera & screen-share frame sampler with 16x16 luma frame-diff deduplication.
 * Prevents burning vision tokens or bandwidth when the shared screen is static.
 */

const HASH_DIM = 16;

/** Compute mean normalized luminance difference (0..1) between two equal-length luma arrays. */
export function computeLumaDelta(prev: Uint8Array | null, next: Uint8Array): number {
  if (!prev || prev.length !== next.length || next.length === 0) return 1;
  let diffSum = 0;
  for (let i = 0; i < next.length; i++) {
    diffSum += Math.abs(next[i]! - prev[i]!);
  }
  return diffSum / (next.length * 255);
}

/** Compute a 16x16 grayscale signature from RGBA pixel data. */
export function extractLumaSignature(rgba: Uint8ClampedArray): Uint8Array {
  const pixelCount = Math.floor(rgba.length / 4);
  const out = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const r = rgba[i * 4]!;
    const g = rgba[i * 4 + 1]!;
    const b = rgba[i * 4 + 2]!;
    out[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }
  return out;
}

export interface SampledVideoFrame {
  jpegBase64: string;
  dataUrl: string;
  width: number;
  height: number;
  changed: boolean;
}

export class VideoFrameSampler {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly diffCanvas: HTMLCanvasElement;
  private readonly diffCtx: CanvasRenderingContext2D | null;
  private lastSignature: Uint8Array | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: false });
    this.diffCanvas = document.createElement('canvas');
    this.diffCanvas.width = HASH_DIM;
    this.diffCanvas.height = HASH_DIM;
    this.diffCtx = this.diffCanvas.getContext('2d', { willReadFrequently: true });
  }

  /**
   * Capture a downscaled JPEG snapshot from an active `<video>` element.
   * When `minDelta > 0`, marks `changed: false` if the screen/camera has not meaningfully changed.
   */
  sample(
    video: HTMLVideoElement,
    options?: { maxEdge?: number; quality?: number; minDelta?: number; force?: boolean }
  ): SampledVideoFrame | null {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh || !this.ctx || !this.diffCtx) return null;

    const maxEdge = options?.maxEdge ?? 1024;
    const quality = options?.quality ?? 0.72;
    const minDelta = options?.minDelta ?? 0.018;

    this.diffCtx.drawImage(video, 0, 0, HASH_DIM, HASH_DIM);
    const sig = extractLumaSignature(this.diffCtx.getImageData(0, 0, HASH_DIM, HASH_DIM).data);
    const delta = computeLumaDelta(this.lastSignature, sig);
    const changed = !!options?.force || delta >= minDelta;

    const scale = Math.min(1, maxEdge / Math.max(vw, vh));
    const width = Math.max(1, Math.round(vw * scale));
    const height = Math.max(1, Math.round(vh * scale));
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    this.ctx.drawImage(video, 0, 0, width, height);

    if (changed) {
      this.lastSignature = sig;
    }

    const dataUrl = this.canvas.toDataURL('image/jpeg', quality);
    const commaIdx = dataUrl.indexOf(',');
    const jpegBase64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : '';
    return { jpegBase64, dataUrl, width, height, changed };
  }

  reset(): void {
    this.lastSignature = null;
  }
}
