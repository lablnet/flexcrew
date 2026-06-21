import { ManagedGuestDriver } from './ManagedGuestDriver.js';
import { WindowsGuestPlatform } from './NativeGuestPlatform.js';
import { PortableRuntimeStore } from './PortableRuntimeStore.js';
import { nodeNativeProcessHost, type NativeProcessHost } from './NativeProcessHost.js';

/** Composition root for a dedicated WSL2 distribution and the shared guest lifecycle. */
export class WindowsHcsDriver extends ManagedGuestDriver {
  constructor(host: NativeProcessHost = nodeNativeProcessHost, store = new PortableRuntimeStore('win32')) {
    super(new WindowsGuestPlatform(host), store, { host });
  }
}
