import { AsyncLocalStorage } from 'node:async_hooks';
import { privacyConfiguration } from '../runtime.js';

/** Work running for the filtering browser proxy, after it validated the destination. */
const browserNetwork = new AsyncLocalStorage<boolean>();
/** Work running for the web search and page-reading tools, when the user allowed them internet. */
const webNetwork = new AsyncLocalStorage<boolean>();
/** Work running for the trusted native hypervisor adapter. */
const nativeRuntime = new AsyncLocalStorage<boolean>();

/** Swaps one property of a Node builtin and remembers how to restore it. */
export type Replace = <T extends object, K extends keyof T>(target: T, key: K, replacement: T[K]) => void;

export const blocked = () => new Error('Private mode blocked a network operation. Browser and shell exceptions do not grant host-service internet access.');

/** Whether host networking is denied right now: private mode on, and not inside an allowed channel. */
export function networkRestricted(): boolean {
  return privacyConfiguration().privateMode && !browserNetwork.getStore() && !webNetwork.getStore();
}

/** Whether the trusted native runtime is starting its own processes. */
export function nativeRuntimeActive(): boolean { return !!nativeRuntime.getStore(); }

/** Trusted native hypervisor adapters enforce guest networking themselves; never use for user commands. */
export function withPrivateNativeRuntime<T>(network: boolean, work: () => T): T {
  if (privacyConfiguration().privateMode && network && !privacyConfiguration().privateShellInternet) throw blocked();
  return nativeRuntime.run(true, work);
}

/** Only the filtering browser proxy calls this, after validating the destination. Never expose through tools/IPC. */
export function withPrivateBrowserNetwork<T>(work: () => T): T { return browserNetwork.run(true, work); }

/**
 * Only the web search and read-URL tools call this, and only when the user turned on "Allow web
 * tools" (a separate switch from the browser and shell ones). Refuses otherwise, so a tool that
 * forgets its own check still cannot open a connection.
 */
export function withPrivateWebNetwork<T>(work: () => T): T {
  const policy = privacyConfiguration();
  if (policy.privateMode && !policy.privateWebTools) throw blocked();
  return webNetwork.run(true, work);
}
