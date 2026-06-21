import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { z } from 'zod';

const MAX_POINTER_BYTES = 4096;
const MAX_MANIFEST_BYTES = 16384;
const SHA256 = /^[a-f0-9]{64}$/;

/** Field names of an installation pointer; the macOS and portable stores historically differ. */
export interface PointerKeys { id: string; hash: string }
export interface VersionedManifest { id: string; directory: string; bytes: Buffer }

/**
 * Resolve `<root>/current.json` to an immutable `versions/<uuid>` directory and return its manifest bytes
 * after checking the pointer's recorded digest. Callers parse and validate the manifest itself.
 *
 * Every step fails closed: oversized pointer or manifest, symlinked version directory or manifest, and
 * any manifest that changed after installation.
 */
export function readVersionedManifest(root: string, keys: PointerKeys, label: string): VersionedManifest | undefined {
  const pointer = path.join(root, 'current.json');
  if (!fs.existsSync(pointer)) return undefined;
  if (fs.statSync(pointer).size > MAX_POINTER_BYTES) throw new Error(`Invalid ${label} installation pointer.`);
  const parsed = z.record(z.string(), z.string()).parse(JSON.parse(fs.readFileSync(pointer, 'utf8')));
  const id = z.string().uuid().parse(parsed[keys.id]);
  const expectedHash = z.string().regex(SHA256).parse(parsed[keys.hash]);
  const directory = path.join(fs.realpathSync(root), 'versions', id);
  if (fs.realpathSync(directory) !== path.resolve(directory)) throw new Error(`${label} version directories cannot be symlinks.`);
  const manifestPath = path.join(directory, 'runtime-manifest.json');
  if (fs.lstatSync(manifestPath).isSymbolicLink() || fs.statSync(manifestPath).size > MAX_MANIFEST_BYTES) throw new Error(`Invalid ${label} manifest.`);
  const bytes = fs.readFileSync(manifestPath);
  if (createHash('sha256').update(bytes).digest('hex') !== expectedHash) throw new Error(`${label} manifest was modified after installation.`);
  return { id, directory, bytes };
}
