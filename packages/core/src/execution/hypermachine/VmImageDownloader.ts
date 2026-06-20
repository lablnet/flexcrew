import { getHostSetting } from '../../config/env.js';
import { NativeRuntimeInstaller } from './NativeRuntimeInstaller.js';
import * as path from 'node:path';
import { PortableRuntimeStore } from './PortableRuntimeStore.js';
import { NativeRuntimeStore } from './NativeRuntimeStore.js';

export interface VmImageStatus {
  isDownloaded: boolean;
  imagePath?: string;
  kernelPath?: string;
  arch: string;
}

/** Compatibility facade: an image is usable only as part of a complete verified runtime. */
export class VmImageDownloader {
  static getBaseUrl(): string { return getHostSetting('VM_RELEASE_URL', 'FLEXCREW_VM_RELEASE_URL') || 'https://github.com/lablnet/flexcrew/releases/download/vm-latest'; }
  static getArchitecture(): 'aarch64' | 'x86_64' { return process.arch === 'arm64' ? 'aarch64' : 'x86_64'; }
  static getLocalImagePaths(): { rootfs: string; kernel: string } {
    if (process.platform !== 'darwin') {
      const runtime = new PortableRuntimeStore().read();
      if (!runtime) throw new Error('Install the complete native runtime before requesting boot image paths.');
      return { rootfs: path.join(runtime.directory, process.platform === 'win32' ? 'rootfs.tar' : 'initrd.gz'), kernel: process.platform === 'win32' ? '' : path.join(runtime.directory, 'kernel') };
    }
    const runtime = new NativeRuntimeStore().read();
    if (!runtime) throw new Error('Install the complete native runtime before requesting boot image paths.');
    return { rootfs: runtime.initrd, kernel: runtime.kernel };
  }
  static checkStatus(): VmImageStatus {
    try {
      if (process.platform !== 'darwin') {
        const runtime = new PortableRuntimeStore().read();
        const images = runtime ? this.getLocalImagePaths() : undefined;
        return { isDownloaded: !!runtime, imagePath: images?.rootfs, kernelPath: images?.kernel, arch: this.getArchitecture() };
      }
      const runtime = new NativeRuntimeStore().read();
      return { isDownloaded: !!runtime, imagePath: runtime?.initrd, kernelPath: runtime?.kernel, arch: this.getArchitecture() };
    } catch { return { isDownloaded: false, arch: this.getArchitecture() }; }
  }
  static async ensureImage(onProgress?: (downloadedBytes: number, totalBytes: number) => void): Promise<string> {
    if (!this.checkStatus().isDownloaded) await new NativeRuntimeInstaller().install({ baseUrl: this.getBaseUrl(), onProgress: progress => onProgress?.(progress.downloaded, progress.total) });
    return this.getLocalImagePaths().rootfs;
  }
}
