import { describe, expect, it } from 'vitest';
import { loopbackSpeechUrl, loopbackUrlProblem } from '../../../src/services/voice/loopbackUrl.js';

describe('the local speech server address', () => {
  it('takes literal loopback addresses only', () => {
    expect(loopbackSpeechUrl('http://127.0.0.1:8080/v1/')).toBe('http://127.0.0.1:8080/v1');
    expect(loopbackSpeechUrl(' https://127.0.0.2:9000/v1 ')).toBe('https://127.0.0.2:9000/v1');
    expect(loopbackSpeechUrl('http://[::1]:8080/v1')).toBe('http://[::1]:8080/v1');
    // Short and hex forms are read by the URL parser as the same loopback address.
    expect(loopbackSpeechUrl('http://127.1:8080')).toBe('http://127.0.0.1:8080');
    expect(loopbackSpeechUrl('http://0x7f.0.0.1:8080')).toBe('http://127.0.0.1:8080');
  });

  it('refuses names, other addresses, credentials and other schemes', () => {
    for (const bad of [
      'http://localhost:8080/v1',
      'http://10.0.0.5:8080/v1',
      'http://0.0.0.0:8080',
      'http://[::ffff:127.0.0.1]:8080',
      'http://user:pw@127.0.0.1:8080',
      'http://127.0.0.1:8080/v1?x=1',
      'ftp://127.0.0.1/v1',
      'file:///tmp/x',
      'not a url',
      '',
    ]) {
      expect(loopbackUrlProblem(bad), bad).not.toBeNull();
      expect(loopbackSpeechUrl(bad), bad).toBeNull();
    }
  });
});
