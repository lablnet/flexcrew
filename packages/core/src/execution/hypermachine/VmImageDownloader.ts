import * as fs from 'fs';
import { getHostSetting } from '../../config/env.js';
import * as path from 'path';
import * as os from 'os';
import * as https from 'https';
import { getVmStoragePaths } from '../../paths/flexcrewPaths.js';

export interface VmImageStatus {
  isDownloaded: boolean;
  imagePath?: string;
  kernelPath?: string;
  arch: string;
}

/**
 * Service to manage local caching and on-demand download of the minimal Alpine VM rootfs.
 * Used by both CLI (on-demand download) and Desktop (bundled / unpacked from extraResources).
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class VmImageDownloader {
  private static readonly DEFAULT_BASE_URL = 'https://github.com/lablnet/flexcrew/releases/download/vm-latest';

  static getBaseUrl(): string {
    return getHostSetting('VM_RELEASE_URL', 'FLEXCREW_VM_RELEASE_URL') || this.DEFAULT_BASE_URL;
  }

  static getArchitecture(): 'aarch64' | 'x86_64' {
    return os.arch() === 'arm64' ? 'aarch64' : 'x86_64';
  }

  static getLocalImagePaths(): { rootfs: string; kernel: string } {
    const { images } = getVmStoragePaths();
    const arch = this.getArchitecture();
    return {
      rootfs: path.join(images, `rootfs-${arch}.tar.gz`),
      kernel: path.join(images, `vmlinux-${arch}`),
    };
  }

  static checkStatus(): VmImageStatus {
    const arch = this.getArchitecture();
    const { rootfs, kernel } = this.getLocalImagePaths();
    
    // Also check generic rootfs.tar.gz
    const genericRootfs = path.join(path.dirname(rootfs), 'rootfs.tar.gz');
    const isDownloaded = fs.existsSync(rootfs) || fs.existsSync(genericRootfs);

    return {
      isDownloaded,
      imagePath: fs.existsSync(rootfs) ? rootfs : (fs.existsSync(genericRootfs) ? genericRootfs : undefined),
      kernelPath: fs.existsSync(kernel) ? kernel : undefined,
      arch,
    };
  }

  /**
   * Ensure the rootfs image is present locally. If missing, downloads it with progress reporting.
   */
  static async ensureImage(onProgress?: (downloadedBytes: number, totalBytes: number) => void): Promise<string> {
    const status = this.checkStatus();
    if (status.isDownloaded && status.imagePath) {
      return status.imagePath;
    }

    const { rootfs } = this.getLocalImagePaths();
    const arch = this.getArchitecture();
    const fileName = `rootfs-${arch}.tar.gz`;
    const url = `${this.getBaseUrl()}/${fileName}`;

    return new Promise((resolve, reject) => {
      // In development / local build fallback: check if local build artifact exists
      const localArtifact = path.resolve(process.cwd(), `native/hypermachine/images/${fileName}`);
      const genericArtifact = path.resolve(process.cwd(), 'native/hypermachine/images/rootfs.tar.gz');
      
      if (fs.existsSync(localArtifact)) {
        fs.copyFileSync(localArtifact, rootfs);
        return resolve(rootfs);
      }
      if (fs.existsSync(genericArtifact)) {
        fs.copyFileSync(genericArtifact, rootfs);
        return resolve(rootfs);
      }

      // Download from CDN/Releases
      const fileStream = fs.createWriteStream(rootfs);
      const req = https.get(url, (res) => {
        if (res.statusCode === 302 || res.statusCode === 301) {
          // Follow redirect
          https.get(res.headers.location!, (redirectRes) => {
            handleDownload(redirectRes);
          }).on('error', reject);
          return;
        }
        handleDownload(res);
      });

      function handleDownload(response: any) {
        if (response.statusCode && response.statusCode >= 400) {
          fileStream.close();
          try { fs.unlinkSync(rootfs); } catch {}
          return reject(new Error(`Failed to download VM image from ${url}: HTTP ${response.statusCode}`));
        }

        const totalBytes = parseInt(response.headers['content-length'] || '0', 10);
        let downloadedBytes = 0;

        response.on('data', (chunk: Buffer) => {
          downloadedBytes += chunk.length;
          fileStream.write(chunk);
          if (onProgress) {
            onProgress(downloadedBytes, totalBytes);
          }
        });

        response.on('end', () => {
          fileStream.end();
          resolve(rootfs);
        });

        response.on('error', (err: any) => {
          fileStream.close();
          try { fs.unlinkSync(rootfs); } catch {}
          reject(err);
        });
      }

      req.on('error', (err) => {
        fileStream.close();
        try { fs.unlinkSync(rootfs); } catch {}
        reject(err);
      });
    });
  }
}
