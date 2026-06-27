import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';

/**
 * Custom Desktop Crew avatars.
 *
 * The renderer never chooses which file the host reads: `crew:pick-custom-avatar` validates the
 * picked image and copies it to `$FLEXCREW_HOME/crew/avatar.<ext>`, and the presence bus reads only
 * that managed file. A preference pointing anywhere else is ignored. SVG is not accepted because it
 * can carry script and external references.
 */

/** Hard cap on avatar size (bytes); also bounds the data URL broadcast to renderers. */
export const MAX_AVATAR_BYTES = 1_500_000;

export type AvatarImageType = 'png' | 'jpeg' | 'gif' | 'webp';

const MIME: Record<AvatarImageType, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

const EXTENSIONS: Record<AvatarImageType, readonly string[]> = {
  png: ['.png'],
  jpeg: ['.jpg', '.jpeg'],
  gif: ['.gif'],
  webp: ['.webp'],
};

/** Extensions offered in the picker dialog (no SVG). */
export const AVATAR_PICKER_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif'];

/** Identify an image by its magic bytes; `null` for anything that is not PNG/JPEG/GIF/WebP. */
export function detectAvatarImageType(bytes: Uint8Array): AvatarImageType | null {
  const startsWith = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith([0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith([0x47, 0x49, 0x46, 0x38]) && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) return 'gif';
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return 'webp';
  return null;
}

/** Validate avatar bytes against the size cap, magic bytes and (when given) the file extension. */
export function validateAvatarBytes(bytes: Uint8Array, fileName?: string): AvatarImageType {
  if (bytes.byteLength === 0) throw new Error('The avatar image is empty.');
  if (bytes.byteLength > MAX_AVATAR_BYTES) throw new Error('Choose an avatar image under 1.5 MB.');
  const type = detectAvatarImageType(bytes);
  if (!type) throw new Error('Choose a PNG, JPEG, GIF or WebP avatar image.');
  if (fileName !== undefined) {
    const ext = path.extname(fileName).toLowerCase();
    if (!EXTENSIONS[type].includes(ext)) {
      throw new Error('The avatar file extension does not match its image contents.');
    }
  }
  return type;
}

/** Directory holding the managed avatar copy. */
export function crewAvatarDir(home: string = getFlexCrewHome()): string {
  return path.join(home, 'crew');
}

function managedAvatarPath(type: AvatarImageType, home: string): string {
  return path.join(crewAvatarDir(home), `avatar.${type === 'jpeg' ? 'jpg' : type}`);
}

/** Every path the managed avatar may live at (one per supported type). */
export function managedAvatarPaths(home: string = getFlexCrewHome()): string[] {
  return (Object.keys(MIME) as AvatarImageType[]).map((type) => managedAvatarPath(type, home));
}

/** Read a candidate file with a size check before reading its contents. */
function readBoundedFile(filePath: string): Buffer {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) throw new Error('The avatar must be a regular file.');
  if (stat.size > MAX_AVATAR_BYTES) throw new Error('Choose an avatar image under 1.5 MB.');
  return fs.readFileSync(filePath);
}

/**
 * Validate a user-picked image and copy it to the managed location (atomically, replacing any
 * previous avatar). Returns the managed path, which is what the preference should store.
 */
export function importCustomAvatar(sourcePath: string, home: string = getFlexCrewHome()): string {
  const bytes = readBoundedFile(path.resolve(sourcePath));
  const type = validateAvatarBytes(bytes, sourcePath);
  const dir = crewAvatarDir(home);
  fs.mkdirSync(dir, { recursive: true });
  const target = managedAvatarPath(type, home);
  const tmp = path.join(dir, `.avatar-${randomUUID()}.tmp`);
  fs.writeFileSync(tmp, bytes, { mode: 0o600 });
  try {
    fs.renameSync(tmp, target);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
  for (const other of managedAvatarPaths(home)) {
    if (other !== target) fs.rmSync(other, { force: true });
  }
  return target;
}

/**
 * Load the managed avatar as a data URL. Returns `undefined` when the preference does not point at
 * the managed file, the file is missing, or its contents fail validation.
 */
export function loadManagedAvatarDataUrl(preferencePath: string | undefined, home: string = getFlexCrewHome()): string | undefined {
  if (!preferencePath?.trim()) return undefined;
  const requested = path.resolve(preferencePath);
  if (!managedAvatarPaths(home).includes(requested)) return undefined;
  try {
    const bytes = readBoundedFile(requested);
    const type = validateAvatarBytes(bytes, requested);
    return `data:${MIME[type]};base64,${bytes.toString('base64')}`;
  } catch {
    return undefined;
  }
}
