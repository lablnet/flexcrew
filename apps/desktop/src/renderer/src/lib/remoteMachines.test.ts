import { describe, expect, it } from 'vitest';
import { machineAddress } from './remoteMachines.js';

describe('machineAddress', () => {
  it('names WSL distributions and SSH addresses with their optional parts', () => {
    expect(machineAddress({ kind: 'wsl', host: 'Ubuntu' })).toBe('WSL · Ubuntu');
    expect(machineAddress({ kind: 'ssh', host: 'web.example.com' })).toBe('web.example.com');
    expect(machineAddress({ kind: 'ssh', host: 'web', user: 'deploy', port: 2222 })).toBe('deploy@web:2222');
  });
});
