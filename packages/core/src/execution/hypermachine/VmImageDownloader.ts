import * as path from 'node:path';
import { getHostSetting } from '../../config/env.js';
import { createRuntimeInstaller } from './RuntimeInstaller.js';
import { PortableRuntimeStore } from './PortableRuntimeStore.js';
import { NativeRuntimeStore } from './NativeRuntimeStore.js';

export interface VmImageStatus {
  isDownloaded: boolean;
  imagePath?: string;
  kernelPath?: string;
  arch: string;
}

interface RuntimeImages { rootfs: string; kernel: string }

/** The only platform branch: where a verified runtime keeps its boot image and kernel (empty kernel = none needed). */
function installedImages(): RuntimeImages | undefined {
  if (process.platform === 'darwin') {
    const runtime = new NativeRuntimeStore().read();
    return runtime && { rootfs: runtime.initrd, kernel: runtime.kernel };
  }
  const runtime = new PortableRuntimeStore().read();
  if (!runtime) return undefined;
  const windows = process.platform === 'win32';
  return { rootfs: path.join(runtime.directory, windows ? 'rootfs.tar' : 'initrd.gz'), kernel: windows ? '' : path.join(runtime.directory, 'kernel') };
}

/**
 * Compatibility facade over the runtime stores and installers: an image is usable only as part of a complete
 * verified runtime, and installation is delegated to the platform's installer.
 */
export class VmImageDownloader {
  static getBaseUrl(): string { return getHostSetting('VM_RELEASE_URL', 'FLEXCREW_VM_RELEASE_URL') || 'https://github.com/lablnet/flexcrew/releases/download/vm-latest'; }
  static getArchitecture(): 'aarch64' | 'x86_64' { return process.arch === 'arm64' ? 'aarch64' : 'x86_64'; }
  static getLocalImagePaths(): { rootfs: string; kernel: string } {
    const images = installedImages();
    if (!images) throw new Error('Install the complete native runtime before requesting boot image paths.');
    return images;
  }
  static checkStatus(): VmImageStatus {
    const arch = this.getArchitecture();
    try {
      const images = installedImages();
      return { isDownloaded: !!images, imagePath: images?.rootfs, kernelPath: images?.kernel, arch };
    } catch { return { isDownloaded: false, arch }; }
  }
  static async ensureImage(onProgress?: (downloadedBytes: number, totalBytes: number) => void): Promise<string> {
    if (!this.checkStatus().isDownloaded) await createRuntimeInstaller().install({ baseUrl: this.getBaseUrl(), onProgress: progress => onProgress?.(progress.downloaded, progress.total) });
    return this.getLocalImagePaths().rootfs;
  }
}
