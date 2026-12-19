import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { transcribeWithWhisperServer } from '../../../src/services/voice/server/adapters/local/whisperServer.js';

/** A real HTTP server on 127.0.0.1, so the address check, the upload and redirect refusal run for real. */
const servers: http.Server[] = [];
async function serve(handler: http.RequestListener): Promise<string> {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
}
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((resolve) => s.close(resolve))));
});

describe('a whisper server on this computer', () => {
  it('receives the audio as a form upload and returns its text', async () => {
    let seen = { path: '', type: '', body: '' };
    const url = await serve((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        seen = { path: req.url ?? '', type: req.headers['content-type'] ?? '', body };
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ text: ' make a note ' }));
      });
    });
    expect(await transcribeWithWhisperServer(url, Buffer.from('RIFF....WAVE'), 'audio/wav', 'es-ES')).toBe('make a note');
    expect(seen.path).toBe('/v1/audio/transcriptions');
    expect(seen.type).toMatch(/^multipart\/form-data/);
    expect(seen.body).toContain('name="model"');
    expect(seen.body).toMatch(/name="language"\r\n\r\nes\r\n/);
    expect(seen.body).not.toMatch(/authorization/i);
  });

  it('never follows a redirect, so the audio is not sent on to another address', async () => {
    let elsewhere = 0;
    const other = await serve((_req, res) => {
      elsewhere += 1;
      res.end(JSON.stringify({ text: 'stolen' }));
    });
    const url = await serve((_req, res) => {
      res.statusCode = 307;
      res.setHeader('location', `${other}/audio/transcriptions`);
      res.end();
    });
    await expect(transcribeWithWhisperServer(url, Buffer.from('RIFF'), 'audio/wav')).rejects.toThrow(/did not answer/);
    expect(elsewhere).toBe(0);
  });

  it('refuses an address that is not on this computer before sending anything', async () => {
    await expect(transcribeWithWhisperServer('http://localhost:1/v1', Buffer.from('RIFF'), 'audio/wav')).rejects.toThrow(/must be on this computer/);
  });

  it('says when the server refuses the audio', async () => {
    const url = await serve((_req, res) => {
      res.statusCode = 500;
      res.end('{}');
    });
    await expect(transcribeWithWhisperServer(url, Buffer.from('RIFF'), 'audio/wav')).rejects.toThrow(/refused the audio \(HTTP 500\)/);
  });
});
