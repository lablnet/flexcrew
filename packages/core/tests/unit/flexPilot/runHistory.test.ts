import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { recordedLine, MAX_RECORD_LINES, MAX_RUN_RECORDS, parseRunRecords, RunRecorder, withRecord, type PilotHostEvent, type PilotRunRecord } from '../../../src/services/flexPilot/index.js';
import { RunHistoryFile } from '../../../src/services/flexPilot/desktop/runHistoryFile.js';

const none = { count: 0, p50: 0, p95: 0, max: 0 };
const timing = { observation: none, transport: none, inference: none, dispatch: none, app_response: none, feedback: none, line: none, total: none };
const state = (id: string, task = 'send the report'): PilotHostEvent => ({ type: 'state', view: { id, phase: 'working', mode: 'background', app: 'Mail', task, steps: 0, note: '' } });
const finished = (id: string): PilotHostEvent => ({ type: 'finished', id, result: { status: 'done', summary: 'sent\nit', turns: 1, commands: 2 }, timing });

function record(id: string, extra: Partial<PilotRunRecord> = {}): PilotRunRecord {
  return { id, task: 't', mode: 'background', app: null, startedAt: 1, endedAt: 2, status: 'done', summary: 's', actions: 0, lines: [], ...extra };
}

describe('the run recorder', () => {
  it("turns one run's events into one text-only record", () => {
    let clock = 100;
    const recorder = new RunRecorder(() => clock);
    expect(recorder.feed(state('r1'))).toBeNull();
    recorder.feed({ type: 'line', line: 'click 1 1', outcome: 'dispatched' });
    recorder.feed({ type: 'said', text: 'done soon' });
    recorder.feed({ type: 'line', line: 'type "secret\u0007"', outcome: 'denied', reason: 'no' });
    clock = 250;
    expect(recorder.feed(finished('other'))).toBeNull();
    const done = recorder.feed(finished('r1'))!;
    expect(done).toEqual({
      id: 'r1', task: 'send the report', mode: 'background', app: 'Mail', startedAt: 100, endedAt: 250, status: 'done', summary: 'sent it', actions: 2,
      lines: [{ line: 'click 1 1', outcome: 'dispatched' }, { line: 'type "…"', outcome: 'denied' }],
    });
    expect(recorder.feed(finished('r1'))).toBeNull();
  });

  it('keeps only the newest lines of a long run', () => {
    const recorder = new RunRecorder();
    recorder.feed(state('r1'));
    for (let i = 0; i < MAX_RECORD_LINES + 10; i++) recorder.feed({ type: 'line', line: `click ${i} 1`, outcome: 'dispatched' });
    const done = recorder.feed(finished('r1'))!;
    expect(done.lines).toHaveLength(MAX_RECORD_LINES);
    expect(done.lines[0]!.line).toBe('click 10 1');
  });
});

describe('what a record keeps of a line', () => {
  it('leaves out what was typed, keeping the verb and the element', () => {
    expect(recordedLine('type "my address is 1 Main St"')).toBe('type "…"');
    expect(recordedLine('  write hello')).toBe('type "…"'.replace('type', 'write'));
    expect(recordedLine('type #4 "pin 1234"')).toBe('type #4 "…"');
    expect(recordedLine('click 1 1')).toBe('click 1 1');
    expect(recordedLine('typewriter 1 1')).toBe('typewriter 1 1');
  });
});

describe('the run history', () => {
  it('keeps the newest records first and at most the limit', () => {
    let list: PilotRunRecord[] = [];
    for (let i = 0; i < MAX_RUN_RECORDS + 5; i++) list = withRecord(list, record(`r${i}`));
    expect(list).toHaveLength(MAX_RUN_RECORDS);
    expect(list[0]!.id).toBe(`r${MAX_RUN_RECORDS + 4}`);
  });

  it('drops malformed records read back from disk', () => {
    const good = record('ok');
    const parsed = parseRunRecords([good, { ...good, id: '' }, { ...good, mode: 'act' }, { ...good, status: 'won' }, { ...good, actions: -1 }, null, 'x', { ...good, id: 'two', lines: [{ line: 'a', outcome: 'b' }, 7] }]);
    expect(parsed.map((r) => r.id)).toEqual(['ok', 'two']);
    expect(parsed[1]!.lines).toEqual([{ line: 'a', outcome: 'b' }]);
    expect(parseRunRecords({ not: 'a list' })).toEqual([]);
  });

  it('is kept in a private file and survives a damaged one', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pilot-history-'));
    const file = new RunHistoryFile(dir);
    expect(file.list()).toEqual([]);
    file.add(record('r1'));
    file.add(record('r2'));
    expect(file.list().map((r) => r.id)).toEqual(['r2', 'r1']);
    expect(file.find('r1')?.id).toBe('r1');
    const stored = path.join(dir, 'flex-pilot-history.json');
    expect(statSync(stored).mode & 0o777).toBe(0o600);
    expect(readFileSync(stored, 'utf8')).not.toContain('data:image');
    file.clear();
    expect(file.list()).toEqual([]);
    writeFileSync(stored, '{ not json');
    expect(file.list()).toEqual([]);
  });
});
