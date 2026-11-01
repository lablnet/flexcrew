import { describe, expect, it } from 'vitest';
import { REMOVED_SECRET_TTL_MS, createRemovedSecrets } from './removedSecrets.js';

describe('removed secrets', () => {
  it('keeps the last password per chat, hands it out once, and forgets it after a while', () => {
    let now = 0;
    const secrets = createRemovedSecrets(() => now);
    secrets.keep('code-1', ['first', 'second']);
    secrets.keep('code-2', []);
    expect(secrets.take('code-2')).toBeNull();
    expect(secrets.take('code-1')).toBe('second');
    expect(secrets.take('code-1')).toBeNull();
    secrets.keep('code-1', ['old']);
    now = REMOVED_SECRET_TTL_MS + 1;
    expect(secrets.take('code-1')).toBeNull();
    secrets.keep('code-1', ['x']);
    secrets.forget('code-1');
    expect(secrets.take('code-1')).toBeNull();
  });
});
