import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';
import type { MessageAttachment, MessageAttachmentKind, StagedAttachmentInput } from '../../types/attachment.js';

const TEXT_READ_LIMIT = 200_000;

const IMAGE_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg', '.ico', '.heic', '.heif',
]);

const IMAGE_MIME_PREFIXES = ['image/'];

export function isImageAttachment(name: string, mimeType?: string): boolean {
  if (mimeType && IMAGE_MIME_PREFIXES.some((p) => mimeType.startsWith(p))) return true;
  const ext = path.extname(name).toLowerCase();
  return IMAGE_EXTENSIONS.has(ext);
}

export function attachmentKindFor(name: string, mimeType?: string, explicit?: MessageAttachmentKind): MessageAttachmentKind {
  if (explicit) return explicit;
  if (isImageAttachment(name, mimeType)) return 'image';
  return 'file';
}

export function getAttachmentsRoot(sessionStoreRoot: string, sessionName: string): string {
  const safeSession = sessionName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const storeKey = crypto.createHash('sha256').update(path.resolve(sessionStoreRoot)).digest('hex').slice(0, 12);
  const dir = path.join(getFlexCrewHome(), 'attachments', storeKey, safeSession);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Deletes every file staged for a chat (used when an incognito chat ends). Missing folders are fine. */
export function removeStagedAttachments(sessionStoreRoot: string, sessionName: string): void {
  fs.rmSync(getAttachmentsRoot(sessionStoreRoot, sessionName), { recursive: true, force: true });
}

function attachmentId(): string {
  return `att-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

function safeFilename(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_') || 'file';
  return base.slice(0, 120);
}

export function stageAttachment(
  sessionStoreRoot: string,
  sessionName: string,
  input: StagedAttachmentInput,
): MessageAttachment {
  if (input.kind === 'directory' && input.sourcePath) {
    const resolved = path.resolve(input.sourcePath);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      throw new Error(`Not a directory: ${input.sourcePath}`);
    }
    const id = attachmentId();
    return {
      id,
      name: input.name || path.basename(resolved),
      kind: 'directory',
      sourcePath: resolved,
      storedPath: resolved,
    };
  }

  const id = attachmentId();
  const filename = safeFilename(input.name);
  const destDir = getAttachmentsRoot(sessionStoreRoot, sessionName);
  const destPath = path.join(destDir, `${id}-${filename}`);

  if (input.data) {
    const buffer = Buffer.from(input.data, 'base64');
    fs.writeFileSync(destPath, buffer);
    const kind = attachmentKindFor(filename, input.mimeType, input.kind);
    return {
      id,
      name: filename,
      kind,
      mimeType: input.mimeType,
      size: buffer.length,
      storedPath: destPath,
      sourcePath: input.sourcePath,
    };
  }

  if (input.sourcePath) {
    const resolved = path.resolve(input.sourcePath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`File not found: ${input.sourcePath}`);
    }
    const stat = fs.statSync(resolved);
    if (stat.isDirectory()) {
      return stageAttachment(sessionStoreRoot, sessionName, {
        ...input,
        kind: 'directory',
        name: input.name || path.basename(resolved),
      });
    }
    fs.copyFileSync(resolved, destPath);
    const kind = attachmentKindFor(filename, input.mimeType, input.kind);
    return {
      id,
      name: filename,
      kind,
      mimeType: input.mimeType,
      size: stat.size,
      storedPath: destPath,
      sourcePath: resolved,
    };
  }

  throw new Error('Attachment requires data or sourcePath');
}

export function stageAttachments(
  sessionStoreRoot: string,
  sessionName: string,
  inputs: StagedAttachmentInput[],
): MessageAttachment[] {
  return inputs.map((input) => stageAttachment(sessionStoreRoot, sessionName, input));
}

export function readAttachmentText(storedPath: string, maxBytes = TEXT_READ_LIMIT): string | null {
  try {
    const resolved = path.resolve(storedPath);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
    const buf = fs.readFileSync(resolved);
    if (buf.length > maxBytes) {
      return buf.subarray(0, maxBytes).toString('utf-8') + '\n... [truncated]';
    }
    return buf.toString('utf-8');
  } catch {
    return null;
  }
}

export function readAttachmentBase64(storedPath: string, maxBytes = 10_000_000): string | null {
  try {
    const resolved = path.resolve(storedPath);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
    const stat = fs.statSync(resolved);
    if (stat.size > maxBytes) return null;
    return fs.readFileSync(resolved).toString('base64');
  } catch {
    return null;
  }
}

export function buildDirectoryListing(
  dirPath: string,
  options?: { maxDepth?: number; maxEntries?: number },
): string {
  const maxDepth = options?.maxDepth ?? 4;
  const maxEntries = options?.maxEntries ?? 200;
  const root = path.resolve(dirPath);
  const lines: string[] = [`Directory: ${root}`, ''];
  let count = 0;

  function walk(current: string, depth: number, prefix: string): void {
    if (count >= maxEntries || depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      lines.push(`${prefix}[inaccessible]`);
      return;
    }
    entries.sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name);
    });
    for (const entry of entries) {
      if (count >= maxEntries) {
        lines.push(`${prefix}... [truncated — more entries omitted]`);
        return;
      }
      if (entry.name.startsWith('.') && entry.name !== '.') continue;
      const rel = path.relative(root, path.join(current, entry.name));
      if (entry.isDirectory()) {
        lines.push(`${prefix}${entry.name}/`);
        count++;
        walk(path.join(current, entry.name), depth + 1, `${prefix}  `);
      } else {
        lines.push(`${prefix}${entry.name}`);
        count++;
      }
      if (rel) void rel;
    }
  }

  walk(root, 0, '');
  return lines.join('\n');
}