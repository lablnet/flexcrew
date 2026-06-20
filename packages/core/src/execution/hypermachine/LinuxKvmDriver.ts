import { ManagedGuestDriver } from './ManagedGuestDriver.js';
import { LinuxGuestPlatform } from './NativeGuestPlatform.js';
import { PortableRuntimeStore } from './PortableRuntimeStore.js';
import { nodeNativeProcessHost, type NativeProcessHost } from './NativeProcessHost.js';

/** Composition root for KVM device emulation, verified artifacts and the shared lifecycle. */
export class LinuxKvmDriver extends ManagedGuestDriver {
  constructor(host: NativeProcessHost = nodeNativeProcessHost, store = new PortableRuntimeStore('linux')) {
    super(new LinuxGuestPlatform(host), store, { host });
  }
}
