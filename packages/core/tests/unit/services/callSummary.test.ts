import { describe, expect, it } from 'vitest';
import { buildCallSummaryPrompt } from '../../../src/prompts/voice/index.js';
import {
  CALL_SUMMARY_HEADING,
  CALL_SUMMARY_MAX_ENTRIES,
  CALL_SUMMARY_MAX_ENTRY_CHARS,
  formatCallDuration,
  formatCallSummaryMessage,
  formatCallTranscript,
  shouldSummarizeCall,
  toCallSummaryEntries,
  type CallTranscriptEntry,
} from '../../../src/services/voice/index.js';

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

describe('shouldSummarizeCall', () => {
  it('skips greetings-only calls', () => {
    expect(shouldSummarizeCall([{ role: 'user', text: 'hello' }, { role: 'assistant', text: 'Hi there!' }])).toBe(false);
  });

  it('needs both the user and FlexCrew to have spoken', () => {
    expect(shouldSummarizeCall([{ role: 'user', text: words(40) }])).toBe(false);
    expect(shouldSummarizeCall([{ role: 'assistant', text: words(40) }, { role: 'user', text: '   ' }])).toBe(false);
  });

  it('does not count tool lines as conversation', () => {
    expect(
      shouldSummarizeCall([
        { role: 'user', text: 'run it' },
        { role: 'tool', text: words(100) },
        { role: 'assistant', text: 'done' },
      ])
    ).toBe(false);
  });

  it('accepts a real exchange', () => {
    expect(shouldSummarizeCall([{ role: 'user', text: words(15) }, { role: 'assistant', text: words(12) }])).toBe(true);
  });
});

describe('toCallSummaryEntries', () => {
  it('drops empty lines, collapses whitespace, caps lines and keeps the latest entries', () => {
    const raw = [
      { role: 'user' as const, text: '  ' },
      { role: 'user' as const, text: 'a \n\n b' },
      ...Array.from({ length: CALL_SUMMARY_MAX_ENTRIES + 5 }, (_, i) => ({ role: 'assistant' as const, text: `line ${i}` })),
      { role: 'tool' as const, text: 'x'.repeat(CALL_SUMMARY_MAX_ENTRY_CHARS + 50) },
    ];
    const entries = toCallSummaryEntries(raw);
    expect(entries).toHaveLength(CALL_SUMMARY_MAX_ENTRIES);
    expect(entries.at(-1)!.text).toHaveLength(CALL_SUMMARY_MAX_ENTRY_CHARS);
    expect(entries.some((e) => e.text === 'a b')).toBe(false); // pushed out by newer lines
    expect(toCallSummaryEntries(raw.slice(0, 2))).toEqual([{ role: 'user', text: 'a b' }]);
  });
});

describe('formatCallTranscript', () => {
  const entries: CallTranscriptEntry[] = [
    { role: 'user', text: 'Book the  room' },
    { role: 'tool', text: 'calendar.create' },
    { role: 'assistant', text: 'Booked for 3 pm.' },
    { role: 'user', text: '' },
  ];

  it('labels speakers and skips empty lines', () => {
    expect(formatCallTranscript(entries)).toBe('You: Book the room\nAction: calendar.create\nFlexCrew: Booked for 3 pm.');
  });

  it('keeps the end of long calls and marks the omission', () => {
    const long = Array.from({ length: 100 }, (_, i): CallTranscriptEntry => ({ role: i % 2 ? 'assistant' : 'user', text: `message number ${i}` }));
    const out = formatCallTranscript(long, 200);
    expect(out.length).toBeLessThanOrEqual(200);
    expect(out.startsWith('[Earlier part of the call omitted]')).toBe(true);
    expect(out.endsWith('FlexCrew: message number 99')).toBe(true);
    expect(out).not.toContain('message number 0\n');
  });

  it('keeps the tail of a single oversized final line', () => {
    const out = formatCallTranscript([{ role: 'user', text: `${'a'.repeat(500)}END` }], 100);
    expect(out.length).toBeLessThanOrEqual(100);
    expect(out.endsWith('END')).toBe(true);
  });
});

describe('buildCallSummaryPrompt', () => {
  it('asks for the short sectioned note and embeds the transcript', () => {
    const prompt = buildCallSummaryPrompt('You: hi\nFlexCrew: hello');
    for (const part of ['**Summary**', '**Decisions**', '**Follow-ups**', '- [ ] task', 'same language', 'never invent', 'No preamble']) {
      expect(prompt).toContain(part);
    }
    expect(prompt).toContain('You: hi\nFlexCrew: hello');
  });
});

describe('formatCallSummaryMessage', () => {
  it('rejects empty model output', () => {
    expect(formatCallSummaryMessage('')).toBeNull();
    expect(formatCallSummaryMessage('  \n ')).toBeNull();
    expect(formatCallSummaryMessage('```markdown\n\n```')).toBeNull();
  });

  it('adds the recognisable heading and duration', () => {
    const message = formatCallSummaryMessage('**Summary**\n- Planned launch', { durationLabel: '4 min' });
    expect(message).toBe(`${CALL_SUMMARY_HEADING} · 4 min\n\n**Summary**\n- Planned launch`);
    expect(formatCallSummaryMessage('**Summary**\n- x')!.startsWith(`${CALL_SUMMARY_HEADING}\n\n`)).toBe(true);
  });

  it('unwraps fenced output and drops a duplicated title', () => {
    expect(formatCallSummaryMessage('```markdown\n# Call summary\n**Summary**\n- x\n```')).toBe(`${CALL_SUMMARY_HEADING}\n\n**Summary**\n- x`);
  });
});

describe('formatCallDuration', () => {
  it('renders plain labels', () => {
    expect(formatCallDuration(undefined)).toBeUndefined();
    expect(formatCallDuration(0)).toBeUndefined();
    expect(formatCallDuration(42)).toBe('42 sec');
    expect(formatCallDuration(240)).toBe('4 min');
    expect(formatCallDuration(3900)).toBe('1 h 5 min');
    expect(formatCallDuration(7200)).toBe('2 h');
  });
});
