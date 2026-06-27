import { describe, it, expect } from 'vitest';
import { ipcErrorMessage } from './ipcError.js';

describe('ipcErrorMessage', () => {
  it('strips the Electron wrapper so the real reason is shown', () => {
    const wrapped = new Error("Error invoking remote method 'agent:edit-message': Error: A message can have at most 50 versions.");
    expect(ipcErrorMessage(wrapped, 'x')).toBe('A message can have at most 50 versions.');
  });
  it('keeps plain messages and falls back when there is none', () => {
    expect(ipcErrorMessage(new Error('Nope'), 'x')).toBe('Nope');
    expect(ipcErrorMessage('weird', 'fallback')).toBe('fallback');
  });
});
