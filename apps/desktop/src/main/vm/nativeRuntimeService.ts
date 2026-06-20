import { NativeRuntimeInstaller, type NativeInstallProgress } from '@flexcrew/core/execution/hypermachine/NativeRuntimeInstaller.js';
import { NativeRuntimeStore } from '@flexcrew/core/execution/hypermachine/NativeRuntimeStore.js';
import { getHypermachine } from '@flexcrew/core/execution/hypermachine/HypermachineManager.js';
import type { NativeRuntimeStatus } from '@flexcrew/core/types/nativeRuntime.js';
import * as os from 'node:os';
import { PortableRuntimeStore } from '@flexcrew/core/execution/hypermachine/PortableRuntimeStore.js';

/** Native lifecycle actions are host UI operations, never agent tools. */
class DesktopNativeRuntime {
  private busy = false;
  private progress?: NativeInstallProgress;
  private error?: string;

  status(): NativeRuntimeStatus {
    let installed = false;
    let version: string | undefined;
    let error = this.error;
    try {
      const runtime = process.platform === 'darwin' ? new NativeRuntimeStore().read() : new PortableRuntimeStore().read();
      installed = !!runtime; version = runtime?.manifest.version;
    } catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
    return { supported: (process.platform === 'darwin' && process.arch === 'arm64' && Number(os.release().split('.')[0]) >= 21) || (['linux', 'win32'].includes(process.platform) && ['x64', 'arm64'].includes(process.arch)), canDownload: process.platform === 'darwin', setupHint: process.platform === 'linux' ? 'Install QEMU with KVM, 9p and VirtIO serial support, and grant your account access to /dev/kvm. Then install a Linux local runtime build.' : process.platform === 'win32' ? 'Enable WSL2, then install a Windows local runtime build. FlexCrew creates a dedicated distribution with automatic drive sharing disabled.' : undefined, installed, version, state: getHypermachine().getStatus().state,
      busy: this.busy, phase: this.progress?.phase, downloaded: this.progress?.downloaded ?? 0, total: this.progress?.total ?? 0, error };
  }

  private async operation(action: () => Promise<void>): Promise<NativeRuntimeStatus> {
    if (this.busy) throw new Error('A native runtime operation is already running.');
    this.busy = true; this.error = undefined;
    try { await action(); }
    catch (failure) { this.error = failure instanceof Error ? failure.message : String(failure); throw failure; }
    finally { this.busy = false; }
    return this.status();
  }

  install(localDirectory?: string): Promise<NativeRuntimeStatus> {
    return this.operation(async () => {
      await getHypermachine().stop();
      await new NativeRuntimeInstaller().install({ localDirectory, onProgress: progress => { this.progress = progress; } });
    });
  }

  start(): Promise<NativeRuntimeStatus> {
    return this.operation(async () => {
      this.progress = { phase: 'Booting and verifying the Linux guest', downloaded: 0, total: 0 };
      try {
        await getHypermachine().ensureStarted({ sharedDirectories: [] });
        const check = await getHypermachine().run({ cmd: `python3 -c 'import platform,docx,pptx,openpyxl; assert platform.system()=="Linux"; print("flexcrew-native-ready")'`, cwd: '/tmp', timeoutSec: 15 });
        if (check.exitCode !== 0 || check.stdout.trim() !== 'flexcrew-native-ready') throw new Error(`Native guest execution verification failed: ${check.stderr}`);
      } catch (failure) { await getHypermachine().stop(); throw failure; }
      this.progress = { phase: 'Guest command transport verified; no host folders shared', downloaded: 0, total: 0 };
    });
  }

  stop(): Promise<NativeRuntimeStatus> {
    return this.operation(async () => { await getHypermachine().stop(); this.progress = undefined; });
  }
}

export const nativeRuntimeService = new DesktopNativeRuntime();
