import { describe, expect, it } from 'vitest';
import { parsePilotArgs } from '../../../src/services/flexPilot/remote/pilotArgs.js';

describe('the bundled flexcrew pilot command', () => {
  it('runs a task by default, with or without "run"', () => {
    expect(parsePilotArgs(['open', 'Notes'])).toEqual({ kind: 'run', task: 'open Notes', follow: true, json: false });
    expect(parsePilotArgs(['run', 'make a note', '--app', 'Notes', '--mode=guide', '--no-wait', '--json'])).toEqual({ kind: 'run', task: 'make a note', app: 'Notes', mode: 'guide', follow: false, json: true });
    expect(parsePilotArgs(['--', 'stop', 'the music'])).toEqual({ kind: 'run', task: 'stop the music', follow: true, json: false });
  });

  it('reads status, stop, mcp and help', () => {
    expect(parsePilotArgs(['status'])).toEqual({ kind: 'status', json: false });
    expect(parsePilotArgs(['status', 'id-1', '--json'])).toEqual({ kind: 'status', id: 'id-1', json: true });
    expect(parsePilotArgs(['stop'])).toEqual({ kind: 'stop' });
    expect(parsePilotArgs(['mcp'])).toEqual({ kind: 'mcp' });
    expect(parsePilotArgs([])).toEqual({ kind: 'help' });
    expect(parsePilotArgs(['open', '--help'])).toEqual({ kind: 'help' });
  });

  it('refuses unknown options, missing values and extra words', () => {
    expect(parsePilotArgs(['x', '--drive'])).toEqual({ kind: 'error', message: 'unknown option --drive' });
    expect(parsePilotArgs(['x', '--mode'])).toEqual({ kind: 'error', message: '--mode needs a value' });
    expect(parsePilotArgs(['x', '--json=yes'])).toEqual({ kind: 'error', message: 'unknown option --json' });
    expect(parsePilotArgs(['mcp', 'now'])).toMatchObject({ kind: 'error' });
    expect(parsePilotArgs(['stop', '--json'])).toMatchObject({ kind: 'error' });
    expect(parsePilotArgs(['status', 'a', 'b'])).toMatchObject({ kind: 'error' });
    expect(parsePilotArgs(['run'])).toEqual({ kind: 'error', message: 'say what Flex Pilot should do' });
  });
});
