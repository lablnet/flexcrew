import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { sanitizePresencePatch, MAX_CALL_STATUS_CHARS } from '../src/main/voice/presencePatch.js';
import {
  decideDisplayCapture,
  freshPendingSourceId,
  PENDING_SOURCE_TTL_MS,
} from '../src/main/voice/displayCapturePolicy.js';
import { CREW_ALLOWED_CHANNELS, isChannelAllowedForScope } from '../src/main/ipcSecurity.js';
import {
  detectAvatarImageType,
  importCustomAvatar,
  loadManagedAvatarDataUrl,
  MAX_AVATAR_BYTES,
  validateAvatarBytes,
} from '../src/main/crews/crewAvatar.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

test('presence patch keeps only call telemetry, clamps levels and drops host-owned keys', () => {
  const raw = JSON.parse(
    '{"callActive":true,"inputLevel":4,"outputLevel":-1,"callPhase":"speaking","pendingApproval":{"id":"x"},"activeMode":"code","sessionName":"evil","crewVisible":true,"__proto__":{"polluted":true}}'
  );
  const patch = sanitizePresencePatch(raw);
  assert.deepEqual(patch, { callActive: true, inputLevel: 1, outputLevel: 0, callPhase: 'speaking' });
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(Object.getPrototypeOf(patch), Object.prototype);
});

test('presence patch rejects wrong types and unknown phases, and caps status text', () => {
  assert.throws(() => sanitizePresencePatch(null));
  assert.throws(() => sanitizePresencePatch([]));
  assert.throws(() => sanitizePresencePatch({ micMuted: 'yes' }));
  assert.throws(() => sanitizePresencePatch({ inputLevel: Number.NaN }));
  assert.throws(() => sanitizePresencePatch({ callPhase: 'hacking' }));
  const long = sanitizePresencePatch({ callStatusText: `a\u0000b${'x'.repeat(500)}` });
  assert.equal(long.callStatusText!.length, MAX_CALL_STATUS_CHARS);
  assert.ok(!long.callStatusText!.includes('\u0000'));
});

test('display capture requires the trusted app main frame and the exact dev origin in dev only', () => {
  const base = { frameUrl: 'file:///app/out/renderer/index.html', isMainFrame: true, senderIsApplication: true, isDev: false };
  assert.equal(decideDisplayCapture(base), true);
  assert.equal(decideDisplayCapture({ ...base, senderIsApplication: false }), false, 'untrusted sender (e.g. Crew or DataHub)');
  assert.equal(decideDisplayCapture({ ...base, isMainFrame: false }), false, 'subframe');
  const dev = { ...base, frameUrl: 'http://localhost:5173/', devServerUrl: 'http://localhost:5173' };
  assert.equal(decideDisplayCapture(dev), false, 'localhost refused outside dev');
  assert.equal(decideDisplayCapture({ ...dev, isDev: true }), true);
  assert.equal(decideDisplayCapture({ ...dev, isDev: true, frameUrl: 'http://localhost:9999/' }), false, 'other local port');
  assert.equal(decideDisplayCapture({ ...base, frameUrl: 'https://example.com/' }), false);
});

test('picked screen source is the only one shared and expires', () => {
  const now = 1_000_000;
  assert.equal(freshPendingSourceId(null, now), null, 'no implicit first-source fallback');
  assert.equal(freshPendingSourceId({ id: 'screen:1:0', selectedAt: now - 1000 }, now), 'screen:1:0');
  assert.equal(freshPendingSourceId({ id: 'screen:1:0', selectedAt: now - PENDING_SOURCE_TTL_MS - 1 }, now), null);
});

test('crew trust scope only reaches the crew preload channels', () => {
  for (const channel of CREW_ALLOWED_CHANNELS) assert.equal(isChannelAllowedForScope('crew', channel), true);
  for (const channel of ['settings:get', 'settings:save-provider', 'agent:send-message', 'voice:update-presence', 'crew:pick-custom-avatar', 'crew:toggle']) {
    assert.equal(isChannelAllowedForScope('crew', channel), false, channel);
  }
  assert.equal(isChannelAllowedForScope('crew', undefined), false);
  assert.equal(isChannelAllowedForScope('application', 'settings:get'), true);
  assert.equal(isChannelAllowedForScope(null, 'crew:get-state'), false);

  // Every channel the crew preload invokes must be allowlisted (and nothing else).
  const preload = fs.readFileSync(path.join(import.meta.dirname, '../src/preload/crew.ts'), 'utf8');
  const invoked = new Set([...preload.matchAll(/ipcRenderer\.invoke\('([^']+)'/g)].map((m) => m[1]));
  assert.deepEqual([...invoked].sort(), [...CREW_ALLOWED_CHANNELS].sort());
});

test('avatar validation checks magic bytes, extension, size and rejects SVG', () => {
  assert.equal(detectAvatarImageType(PNG), 'png');
  assert.equal(detectAvatarImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'jpeg');
  assert.equal(detectAvatarImageType(Buffer.from('GIF89a....')), 'gif');
  assert.equal(detectAvatarImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')), 'webp');
  assert.equal(detectAvatarImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
  assert.throws(() => validateAvatarBytes(Buffer.from('<svg/>'), 'a.svg'));
  assert.throws(() => validateAvatarBytes(PNG, 'avatar.jpg'), /extension/);
  assert.throws(() => validateAvatarBytes(Buffer.concat([PNG, Buffer.alloc(MAX_AVATAR_BYTES)]), 'big.png'), /1\.5 MB/);
  assert.equal(validateAvatarBytes(PNG, 'ok.png'), 'png');
});

test('avatars are imported into the managed location and only that file is ever read', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-avatar-'));
  try {
    const source = path.join(home, 'picked.png');
    fs.writeFileSync(source, PNG);
    const managed = importCustomAvatar(source, home);
    assert.equal(managed, path.join(home, 'crew', 'avatar.png'));
    assert.match(loadManagedAvatarDataUrl(managed, home) ?? '', /^data:image\/png;base64,/);
    // Arbitrary paths in the preference are ignored, even valid images.
    assert.equal(loadManagedAvatarDataUrl(source, home), undefined);
    assert.equal(loadManagedAvatarDataUrl('/etc/passwd', home), undefined);
    // A tampered managed file fails validation.
    fs.writeFileSync(managed, '<svg/>');
    assert.equal(loadManagedAvatarDataUrl(managed, home), undefined);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('crew may answer approvals only through crew:resolve-approval, never the general approval route', () => {
  assert.equal(isChannelAllowedForScope('crew', 'crew:resolve-approval'), true);
  for (const channel of ['agent:approve', 'agent:resolve-approval', 'agent:qa-answer']) {
    assert.equal(isChannelAllowedForScope('crew', channel), false, channel);
  }
  const preload = fs.readFileSync(path.join(import.meta.dirname, '../src/preload/crew.ts'), 'utf8');
  assert.match(preload, /ipcRenderer\.invoke\('crew:resolve-approval', id, choice\)/);
});
