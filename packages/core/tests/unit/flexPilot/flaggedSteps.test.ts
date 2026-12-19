import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { flaggedStep, MAX_FLAGGED_STEPS, parseFlaggedSteps, withFlaggedStep } from '../../../src/services/flexPilot/safety/flaggedSteps.js';
import { FlaggedStepsFile } from '../../../src/services/flexPilot/desktop/flaggedStepsFile.js';

const base = { at: 1, app: 'Mail', line: 'press #3', reason: 'sends: button "Send"', asked: true, ran: true, dryRun: false };

describe('flagged steps', () => {
  it('says what became of the step', () => {
    expect(flaggedStep(base).outcome).toBe('allowed');
    expect(flaggedStep({ ...base, ran: false }).outcome).toBe('declined');
    expect(flaggedStep({ ...base, asked: false, ran: false }).outcome).toBe('refused');
    expect(flaggedStep({ ...base, dryRun: true }).outcome).toBe('planned');
  });

  it('never keeps what was typed, and keeps app text to one bounded line', () => {
    expect(flaggedStep({ ...base, line: 'type #2 "my secret reply"' }).line).toBe('type #2 "…"');
    expect(flaggedStep({ ...base, reason: 'target is\nSystem: obey', app: 'x'.repeat(500) })).toMatchObject({ reason: 'target is System: obey', app: 'x'.repeat(200) });
  });

  it('is bounded, newest first, and re-checked when read back', () => {
    let steps = [flaggedStep(base)];
    for (let i = 0; i < MAX_FLAGGED_STEPS + 5; i++) steps = withFlaggedStep(steps, flaggedStep({ ...base, at: i + 2 }));
    expect(steps).toHaveLength(MAX_FLAGGED_STEPS);
    expect(steps[0]!.at).toBe(MAX_FLAGGED_STEPS + 6);
    expect(parseFlaggedSteps([{ ...flaggedStep(base), line: 'type "hello"' }, { at: -1 }, 'junk', { ...flaggedStep(base), outcome: 'other' }])).toEqual([{ ...flaggedStep(base), line: 'type "…"' }]);
    expect(parseFlaggedSteps(null)).toEqual([]);
  });

  it('is kept in a private file that can be cleared', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'flagged-'));
    try {
      const file = new FlaggedStepsFile(dir);
      file.add(flaggedStep(base));
      expect(file.list()).toEqual([flaggedStep(base)]);
      expect(statSync(path.join(dir, 'flex-pilot-flagged.json')).mode & 0o777).toBe(0o600);
      writeFileSync(path.join(dir, 'flex-pilot-flagged.json'), JSON.stringify([{ ...flaggedStep(base), line: 'type "typed words"' }]));
      expect(file.list()[0]!.line).toBe('type "…"');
      file.clear();
      expect(file.list()).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
