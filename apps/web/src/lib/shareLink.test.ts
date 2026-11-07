import { describe, expect, it } from 'vitest';
import { shareUrl } from './shareLink.js';

describe('shareUrl', () => {
  it('builds the public address from the origin and token', () => expect(shareUrl('https://app.example.com', 'abc')).toBe('https://app.example.com/s/abc'));
});
