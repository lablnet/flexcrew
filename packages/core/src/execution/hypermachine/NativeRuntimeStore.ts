import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';

export const runtimeFiles = ['vz-runner', 'vz-runner.capabilities.json', 'vmlinux-aarch64', 'initrd-aarch64.gz'] as const;
export const nativeRuntimeManifestSchema = z.object({
  protocolVersion: z.literal(1), platform: z.literal('darwin'), arch: z.literal('arm64'),
  version: z.string().min(1).max(100),
  files: z.array(z.object({ name: z.enum(runtimeFiles), size: z.number().int().min(1).max(1024 * 1024 * 1024), sha256: z.string().regex(/^[a-f0-9]{64}$/) })).length(4),
}).refine(value => new Set(value.files.map(file => file.name)).size === 4, 'Runtime assets must be unique.')
  .refine(value => value.files.every(file => file.size <= ({ 'vz-runner': 64 * 1024 * 1024, 'vz-runner.capabilities.json': 8192, 'vmlinux-aarch64': 128 * 1024 * 1024, 'initrd-aarch64.gz': 1024 * 1024 * 1024 }[file.name])), 'Runtime asset exceeds its format limit.');
export type NativeRuntimeManifest = z.infer<typeof nativeRuntimeManifestSchema>;
export interface InstalledNativeRuntime { directory: string; manifest: NativeRuntimeManifest; runner: string; kernel: string; initrd: string }

/** Immutable version directories plus a single atomically replaced installation pointer. */
export class NativeRuntimeStore {
  constructor(readonly root = path.join(getFlexCrewHome(), 'vm', 'runtime')) {}

  read(): InstalledNativeRuntime | undefined {
    const pointer = path.join(this.root, 'current.json');
    if (!fs.existsSync(pointer)) return undefined;
    if (fs.statSync(pointer).size > 4096) throw new Error('Invalid native runtime installation pointer.');
    const current = z.object({ directory: z.string().uuid(), manifestSha256: z.string().regex(/^[a-f0-9]{64}$/) }).parse(JSON.parse(fs.readFileSync(pointer, 'utf8')));
    const directory = path.join(fs.realpathSync(this.root), 'versions', current.directory);
    if (fs.realpathSync(directory) !== path.resolve(directory)) throw new Error('Native runtime directories cannot be symlinks.');
    const manifestPath = path.join(directory, 'runtime-manifest.json');
    if (fs.statSync(manifestPath).size > 16384) throw new Error('Native runtime manifest is too large.');
    const bytes = fs.readFileSync(manifestPath);
    if (createHash('sha256').update(bytes).digest('hex') !== current.manifestSha256) throw new Error('Native runtime manifest changed after installation.');
    const manifest = nativeRuntimeManifestSchema.parse(JSON.parse(bytes.toString('utf8')));
    for (const file of manifest.files) {
      const target = path.join(directory, file.name);
      if (fs.lstatSync(target).isSymbolicLink() || !fs.statSync(target).isFile() || fs.statSync(target).size !== file.size) throw new Error(`Missing or modified native runtime asset: ${file.name}`);
    }
    return { directory, manifest, runner: path.join(directory, 'vz-runner'), kernel: path.join(directory, 'vmlinux-aarch64'), initrd: path.join(directory, 'initrd-aarch64.gz') };
  }
}

export async function hashRuntimeFile(filename: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const bytes of fs.createReadStream(filename)) hash.update(bytes);
  return hash.digest('hex');
}

export async function verifyRuntimeFiles(runtime: InstalledNativeRuntime): Promise<void> {
  for (const file of runtime.manifest.files) {
    if ((await fs.promises.stat(path.join(runtime.directory, file.name))).size !== file.size) throw new Error(`Native runtime size check failed: ${file.name}`);
    if (await hashRuntimeFile(path.join(runtime.directory, file.name)) !== file.sha256) throw new Error(`Native runtime checksum failed: ${file.name}`);
  }
}
