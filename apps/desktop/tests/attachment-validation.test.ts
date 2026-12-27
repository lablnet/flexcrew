import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { parseSessionName, parseStagedBlobs, resolvePreviewPath } from '../src/main/attachmentValidation.js';

const b64 = (text: string) => Buffer.from(text).toString('base64');

test('parseStagedBlobs accepts pasted/uploaded contents and drops unknown fields', () => {
  const out = parseStagedBlobs([
    { name: 'notes.txt', data: b64('hello'), mimeType: 'text/plain', kind: 'file', extra: 'ignored' },
    { name: 'shot.png', data: b64('png-bytes'), kind: 'image' },
  ]);
  assert.deepEqual(out, [
    { name: 'notes.txt', data: b64('hello'), mimeType: 'text/plain', kind: 'file' },
    { name: 'shot.png', data: b64('png-bytes'), kind: 'image' },
  ]);
  assert.deepEqual(parseStagedBlobs([]), []);
});

test('parseStagedBlobs refuses file paths, directories and bad data', () => {
  // The hole being closed: a renderer naming a file on disk to copy into the chat.
  assert.throws(() => parseStagedBlobs([{ name: 'id_rsa', sourcePath: '/Users/me/.ssh/id_rsa' }]), /file picker/);
  assert.throws(() => parseStagedBlobs([{ name: 'x', data: b64('a'), sourcePath: '/etc/passwd' }]), /file picker/);
  assert.throws(() => parseStagedBlobs([{ name: 'home', data: b64('a'), kind: 'directory' }]), /kind/);
  assert.throws(() => parseStagedBlobs([{ name: 'x', data: 'not base64!!' }]), /not valid/);
  assert.throws(() => parseStagedBlobs([{ name: 'x', data: '' }]), /not valid/);
  assert.throws(() => parseStagedBlobs([{ name: '', data: b64('a') }]), /name/);
  assert.throws(() => parseStagedBlobs([{ name: 'x', data: b64('a'), mimeType: 'text/plain; evil' }]), /type/);
  assert.throws(() => parseStagedBlobs('nope'), /list/);
  assert.throws(() => parseStagedBlobs(Array.from({ length: 21 }, () => ({ name: 'x', data: b64('a') }))), /at most/);
});

test('parseSessionName requires a bounded non-empty string', () => {
  assert.equal(parseSessionName('chat-123'), 'chat-123');
  assert.throws(() => parseSessionName(''), /chat name/);
  assert.throws(() => parseSessionName(42), /chat name/);
  assert.throws(() => parseSessionName('x'.repeat(300)), /chat name/);
});

/** Make a file link; false where Windows refuses one (only administrators and Developer Mode may). */
function linkIfAllowed(target: string, link: string): boolean {
  try {
    fs.symlinkSync(target, link);
    return true;
  } catch (error) {
    if (process.platform === 'win32' && (error as NodeJS.ErrnoException).code === 'EPERM') return false;
    throw error;
  }
}

test('resolvePreviewPath only reads files inside the attachment store', (t) => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-preview-')));
  try {
    const root = path.join(tmp, 'attachments');
    const inside = path.join(root, 'store', 'chat', 'att-1-notes.txt');
    fs.mkdirSync(path.dirname(inside), { recursive: true });
    fs.writeFileSync(inside, 'hello');
    const outside = path.join(tmp, 'secret.txt');
    fs.writeFileSync(outside, 'top secret');
    const sneaky = path.join(root, 'store', 'chat', 'link.txt');
    const linked = linkIfAllowed(outside, sneaky);
    const folder = path.join(tmp, 'project');
    fs.mkdirSync(folder);

    assert.deepEqual(resolvePreviewPath(inside, root), { kind: 'file', path: inside });
    assert.equal(resolvePreviewPath(outside, root), null, 'files outside the store get no preview');
    if (linked) assert.equal(resolvePreviewPath(sneaky, root), null, 'a symlink inside the store pointing out is refused');
    else t.diagnostic('Windows refused to make a file link (it needs Developer Mode), so the link check did not run.');
    assert.equal(resolvePreviewPath(path.join(root, 'store', '..', '..', 'secret.txt'), root), null, 'no .. escapes');
    assert.deepEqual(resolvePreviewPath(folder, root), { kind: 'directory', path: folder }, 'folders are described only');
    assert.equal(resolvePreviewPath('relative/path.txt', root), null);
    assert.equal(resolvePreviewPath(42, root), null);
    assert.equal(resolvePreviewPath(path.join(tmp, 'missing.txt'), root), null);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
