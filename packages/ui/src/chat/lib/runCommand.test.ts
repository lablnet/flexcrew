import { describe, expect, it } from 'vitest';
import { commandToRun, runButtonLabel, runFailureMessage } from './runCommand.js';

describe('command blocks', () => {
  it('offers Run only when the host can run commands and the block is one shell line', () => {
    expect(commandToRun('bash', 'npm test', true)).toBe('npm test');
    expect(commandToRun('bash', 'npm test', false)).toBeNull();
    expect(commandToRun('bash', 'a\nb', true)).toBeNull();
    expect(commandToRun('ts', 'npm test', true)).toBeNull();
  });

  it('explains a failed start in plain words', () => {
    expect(runFailureMessage(new Error("Error invoking remote method 'terminal:run': Error: The VM could not start."))).toBe('The VM could not start.');
    expect(runFailureMessage(new Error('Every terminal tab is busy.'))).toBe('Every terminal tab is busy.');
    expect(runFailureMessage('plain')).toBe('plain');
    expect(runFailureMessage(undefined)).toBe('The command could not be started.');
    expect(runFailureMessage(new Error('x'.repeat(500))).length).toBe(201);
  });

  it('labels the button by phase', () => {
    expect(runButtonLabel({ phase: 'idle' })).toBe('Run');
    expect(runButtonLabel({ phase: 'starting' })).toBe('Starting…');
    expect(runButtonLabel({ phase: 'started' })).toBe('Started');
    expect(runButtonLabel({ phase: 'failed', message: 'x' })).toBe('Run');
  });
});
