/**
 * Pure RIFF/WAVE PCM encoder & decoder shared by the Electron ONNX voice worker
 * (Whisper 16kHz Float32 input and Kokoro 24kHz WAV output).
 */

export interface DecodedWav {
  samples: Float32Array;
  sampleRate: number;
}

/**
 * Decode a standard PCM WAV buffer into mono 16kHz Float32Array samples suitable for Whisper.
 */
export function decodeWavToMono16k(wavBytes: Buffer): DecodedWav {
  if (wavBytes.byteLength < 44) {
    throw new Error('Invalid WAV buffer: too short.');
  }
  if (wavBytes.toString('ascii', 0, 4) !== 'RIFF' || wavBytes.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Unsupported audio format: expected RIFF/WAVE.');
  }

  let sampleRate = 16000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let audioFormat = 1;
  let dataOffset = -1;
  let dataLength = 0;

  let offset = 12;
  while (offset + 8 <= wavBytes.byteLength) {
    const chunkId = wavBytes.toString('ascii', offset, offset + 4);
    const chunkSize = wavBytes.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;

    if (chunkId === 'fmt ' && chunkStart + 16 <= wavBytes.byteLength) {
      audioFormat = wavBytes.readUInt16LE(chunkStart);
      numChannels = Math.max(1, wavBytes.readUInt16LE(chunkStart + 2));
      sampleRate = wavBytes.readUInt32LE(chunkStart + 4);
      bitsPerSample = wavBytes.readUInt16LE(chunkStart + 14);
    } else if (chunkId === 'data') {
      dataOffset = chunkStart;
      dataLength = Math.min(chunkSize, wavBytes.byteLength - chunkStart);
      break;
    }

    offset = chunkStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset === -1 || dataLength <= 0) {
    return { samples: new Float32Array(0), sampleRate: 16000 };
  }

  const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
  const frameStride = bytesPerSample * numChannels;
  const frameCount = Math.floor(dataLength / frameStride);
  const mono = new Float32Array(frameCount);

  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const pos = dataOffset + i * frameStride + ch * bytesPerSample;
      if (audioFormat === 3 && bitsPerSample === 32) {
        sum += wavBytes.readFloatLE(pos);
      } else if (bitsPerSample === 16) {
        sum += wavBytes.readInt16LE(pos) / 32768;
      } else if (bitsPerSample === 8) {
        sum += (wavBytes.readUInt8(pos) - 128) / 128;
      }
    }
    mono[i] = Math.max(-1, Math.min(1, sum / numChannels));
  }

  if (sampleRate === 16000 || mono.length === 0) {
    return { samples: mono, sampleRate: 16000 };
  }

  // Linear resample to 16kHz for Whisper.
  const ratio = sampleRate / 16000;
  const outLen = Math.max(1, Math.round(mono.length / ratio));
  const resampled = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const a = mono[Math.min(mono.length - 1, idx)] ?? 0;
    const b = mono[Math.min(mono.length - 1, idx + 1)] ?? a;
    resampled[i] = a + (b - a) * frac;
  }
  return { samples: resampled, sampleRate: 16000 };
}

/**
 * Encode mono Float32 PCM samples (e.g. Kokoro 24kHz speech output) into a 16-bit RIFF/WAVE Buffer.
 */
export function encodeFloat32ToWav(samples: Float32Array, sampleRate = 24000): Buffer {
  const dataBytes = samples.length * 2;
  const out = Buffer.alloc(44 + dataBytes);

  out.write('RIFF', 0, 4, 'ascii');
  out.writeUInt32LE(36 + dataBytes, 4);
  out.write('WAVE', 8, 4, 'ascii');
  out.write('fmt ', 12, 4, 'ascii');
  out.writeUInt32LE(16, 16); // PCM chunk size
  out.writeUInt16LE(1, 20); // AudioFormat = PCM
  out.writeUInt16LE(1, 22); // Mono
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * 2, 28); // ByteRate
  out.writeUInt16LE(2, 32); // BlockAlign
  out.writeUInt16LE(16, 34); // BitsPerSample
  out.write('data', 36, 4, 'ascii');
  out.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]!));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    out.writeInt16LE(int16, 44 + i * 2);
  }
  return out;
}
