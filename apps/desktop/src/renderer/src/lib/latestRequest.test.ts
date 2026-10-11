import { describe, expect, it } from 'vitest';
import { latestRequest } from './latestRequest.js';

describe('latestRequest', () => {
  it('lets only the newest request through, and none after cancel', () => {
    const requests = latestRequest();
    const first = requests.begin();
    const second = requests.begin();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
    requests.cancel();
    expect(second()).toBe(false);
  });
});
