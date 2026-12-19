import { describe, expect, it } from 'vitest';
import { PartialTranscripts } from './partialTranscripts.js';

describe('partial transcripts', () => {
  it('asks for one about every second of speech, one at a time', () => {
    const p = new PartialTranscripts({ everyMs: 1000 });
    expect(p.due(5000)).toBe(false);
    p.speechStarted(0);
    expect(p.due(999)).toBe(false);
    expect(p.due(1000)).toBe(true);
    const t = p.begin(1000);
    // A slow transcription is not overlapped by the next.
    expect(p.due(2500)).toBe(false);
    expect(p.settle(t, ' open the ')).toBe('open the');
    expect(p.due(1999)).toBe(false);
    expect(p.due(2000)).toBe(true);
  });

  it('drops a result that is overtaken, empty, or comes after the request ended', () => {
    const p = new PartialTranscripts({ everyMs: 1000 });
    p.speechStarted(0);
    const first = p.begin(1000);
    p.speechStarted(1500);
    expect(p.settle(first, 'old request')).toBeNull();
    const second = p.begin(2500);
    expect(p.settle(second, '   ')).toBeNull();
    const third = p.begin(3500);
    p.stop();
    expect(p.settle(third, 'too late')).toBeNull();
    expect(p.due(9000)).toBe(false);
  });
});
