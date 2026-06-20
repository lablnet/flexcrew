import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';
import { fileMatchesChecksum } from './NativeRuntimeStore.js';

const asset = z.object({ name: z.enum(['kernel', 'initrd.gz', 'rootfs.tar']), size: z.number().int().positive().max(1024 ** 3), sha256: z.string().regex(/^[a-f0-9]{64}$/) });
export const portableManifestSchema = z.object({
  protocolVersion: z.literal(1), platform: z.enum(['linux', 'win32']), arch: z.enum(['x64', 'arm64']),
  version: z.string().min(1).max(100), files: z.array(asset).min(1).max(2),
}).superRefine((manifest, ctx) => {
  const names = manifest.files.map(file => file.name).sort().join(',');
  if (names !== (manifest.platform === 'linux' ? 'initrd.gz,kernel' : 'rootfs.tar')) ctx.addIssue({ code: 'custom', message: 'Unexpected native runtime asset list.' });
});
export type PortableManifest = z.infer<typeof portableManifestSchema>;
export interface PortableRuntime { directory: string; manifest: PortableManifest; distro: string }

/** Filesystem adapter for reading and verifying immutable portable runtime artifacts. */
export class PortableRuntimeStore {
  constructor(readonly platform: 'linux' | 'win32' = process.platform === 'win32' ? 'win32' : 'linux', readonly arch = process.arch,
    readonly root = path.join(getFlexCrewHome(), 'vm', 'portable', `${platform}-${arch}`)) {}

  read(): PortableRuntime | undefined {
    const pointer = path.join(this.root, 'current.json');
    if (!fs.existsSync(pointer)) return undefined;
    if (fs.statSync(pointer).size > 4096) throw new Error('Invalid portable runtime pointer.');
    const current = z.object({ id: z.string().uuid(), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).parse(JSON.parse(fs.readFileSync(pointer, 'utf8')));
    const directory = path.join(fs.realpathSync(this.root), 'versions', current.id);
    if (fs.realpathSync(directory) !== path.resolve(directory)) throw new Error('Runtime version directories cannot be symlinks.');
    const filename = path.join(directory, 'runtime-manifest.json');
    if (fs.lstatSync(filename).isSymbolicLink() || fs.statSync(filename).size > 16384) throw new Error('Invalid portable manifest.');
    const bytes = fs.readFileSync(filename);
    if (createHash('sha256').update(bytes).digest('hex') !== current.sha256) throw new Error('Portable runtime manifest was modified.');
    const manifest = portableManifestSchema.parse(JSON.parse(bytes.toString('utf8')));
    if (manifest.platform !== this.platform || manifest.arch !== this.arch) throw new Error('Runtime does not match this host platform/architecture.');
    for (const file of manifest.files) {
      const stat = fs.lstatSync(path.join(directory, file.name));
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== file.size) throw new Error(`Runtime asset changed: ${file.name}`);
    }
    return { directory, manifest, distro: `FlexCrew-${current.id}` };
  }

  async verify(runtime: PortableRuntime): Promise<void> {
    for (const file of runtime.manifest.files) if (!await fileMatchesChecksum(path.join(runtime.directory, file.name), file.sha256)) throw new Error(`Runtime checksum failed: ${file.name}`);
  }

}
