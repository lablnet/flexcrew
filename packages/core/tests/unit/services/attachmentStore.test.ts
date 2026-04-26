import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import {
  stageAttachment,
  readAttachmentText,
  buildDirectoryListing,
  isImageAttachment,
} from '../../../src/services/attachment/attachmentStore.js';

describe('attachmentStore', () => {
  let tmp: string;
  let storeRoot: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-att-'));
    storeRoot = path.join(tmp, 'store');
    fs.mkdirSync(storeRoot, { recursive: true });
    process.env.AGENTBUILD_HOME = path.join(tmp, 'home');
  });

  afterEach(() => {
    delete process.env.AGENTBUILD_HOME;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('stages file from source path', () => {
    const src = path.join(tmp, 'note.txt');
    fs.writeFileSync(src, 'hello attachment');
    const att = stageAttachment(storeRoot, 'sess-1', { name: 'note.txt', sourcePath: src });
    expect(att.kind).toBe('file');
    expect(fs.existsSync(att.storedPath)).toBe(true);
    expect(readAttachmentText(att.storedPath)).toBe('hello attachment');
  });

  it('stages directory reference', () => {
    const dir = path.join(tmp, 'proj');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'a.ts'), 'export {}');
    const att = stageAttachment(storeRoot, 'sess-1', {
      name: 'proj',
      sourcePath: dir,
      kind: 'directory',
    });
    expect(att.kind).toBe('directory');
    const listing = buildDirectoryListing(att.storedPath);
    expect(listing).toContain('a.ts');
  });

  it('detects images', () => {
    expect(isImageAttachment('photo.png', 'image/png')).toBe(true);
    expect(isImageAttachment('doc.pdf')).toBe(false);
  });
});