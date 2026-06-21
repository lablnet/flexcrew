import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { readVersionedManifest } from './RuntimePointer.js';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';

const MIB = 1024 * 1024;
export const runtimeFiles = ['vz-runner', 'vz-runner.capabilities.json', 'vmlinux-aarch64', 'initrd-aarch64.gz'] as const;
/** Upper bound per asset kind; a manifest cannot make the installer accept anything larger. */
export const RUNTIME_FILE_SIZE_LIMITS: Record<typeof runtimeFiles[number], number> = {
  'vz-runner': 64 * MIB, 'vz-runner.capabilities.json': 8192, 'vmlinux-aarch64': 128 * MIB, 'initrd-aarch64.gz': 1024 * MIB,
};
export const nativeRuntimeManifestSchema = z.object({
  protocolVersion: z.literal(1), platform: z.literal('darwin'), arch: z.literal('arm64'),
  version: z.string().min(1).max(100),
  files: z.array(z.object({ name: z.enum(runtimeFiles), size: z.number().int().min(1).max(1024 * MIB), sha256: z.string().regex(/^[a-f0-9]{64}$/) })).length(runtimeFiles.length),
}).refine(value => new Set(value.files.map(file => file.name)).size === runtimeFiles.length, 'Runtime assets must be unique.')
  .refine(value => value.files.every(file => file.size <= RUNTIME_FILE_SIZE_LIMITS[file.name]), 'Runtime asset exceeds its format limit.');
export type NativeRuntimeManifest = z.infer<typeof nativeRuntimeManifestSchema>;
export interface InstalledNativeRuntime { directory: string; manifest: NativeRuntimeManifest; runner: string; kernel: string; initrd: string }

/** An installed asset must be a real file (not a link) of exactly the size the manifest recorded. */
function assertIntactAsset(target: string, file: { name: string; size: number }): void {
  const problem = (() => {
    if (fs.lstatSync(target).isSymbolicLink()) return 'is a symbolic link';
    const stat = fs.statSync(target);
    if (!stat.isFile()) return 'is not a regular file';
    if (stat.size !== file.size) return `has size ${stat.size}, expected ${file.size}`;
    return undefined;
  })();
  if (problem) throw new Error(`Missing or modified native runtime asset: ${file.name} ${problem}`);
}

/** Immutable version directories plus a single atomically replaced installation pointer. */
export class NativeRuntimeStore {
  constructor(readonly root = path.join(getFlexCrewHome(), 'vm', 'runtime')) {}

  read(): InstalledNativeRuntime | undefined {
    const current = readVersionedManifest(this.root, { id: 'directory', hash: 'manifestSha256' }, 'Native runtime');
    if (!current) return undefined;
    const { directory, bytes } = current;
    const manifest = nativeRuntimeManifestSchema.parse(JSON.parse(bytes.toString('utf8')));
    for (const file of manifest.files) {
      assertIntactAsset(path.join(directory, file.name), file);
    }
    return { directory, manifest, runner: path.join(directory, 'vz-runner'), kernel: path.join(directory, 'vmlinux-aarch64'), initrd: path.join(directory, 'initrd-aarch64.gz') };
  }
}

export async function hashRuntimeFile(filename: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const bytes of fs.createReadStream(filename)) hash.update(bytes);
  return hash.digest('hex');
}

/** Files already proven to match a checksum, keyed by path and invalidated by any change to the file's identity. */
const verifiedFiles = new Map<string, string>();

/**
 * Checksum a runtime asset, skipping the re-read of up to ~1 GB when the file is provably unchanged since
 * it last matched this digest in this process (size, inode, mtime and ctime all identical).
 */
export async function fileMatchesChecksum(filename: string, sha256: string): Promise<boolean> {
  const stat = await fs.promises.stat(filename, { bigint: true });
  const fingerprint = `${sha256}:${stat.size}:${stat.ino}:${stat.mtimeNs}:${stat.ctimeNs}`;
  if (verifiedFiles.get(filename) === fingerprint) return true;
  if (await hashRuntimeFile(filename) !== sha256) { verifiedFiles.delete(filename); return false; }
  verifiedFiles.set(filename, fingerprint);
  return true;
}

export async function verifyRuntimeFiles(runtime: InstalledNativeRuntime): Promise<void> {
  for (const file of runtime.manifest.files) {
    const filename = path.join(runtime.directory, file.name);
    if ((await fs.promises.stat(filename)).size !== file.size) throw new Error(`Native runtime size check failed: ${file.name}`);
    if (!await fileMatchesChecksum(filename, file.sha256)) throw new Error(`Native runtime checksum failed: ${file.name}`);
  }
}
