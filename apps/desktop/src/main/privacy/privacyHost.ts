import { app, session, shell } from 'electron';
import { assertPrivateCapability, configurePrivacy, privacyConfiguration } from '@flexcrew/core/services/privacy/runtime.js';
import { privacyPreferencesSchema } from '@flexcrew/core/services/privacy/policy.js';
import { installPrivateNodeBoundary } from '@flexcrew/core/services/privacy/nodeBoundary.js';
import { desktopSettings } from '../settings/settingsService.js';
import { guardPrivateSession } from './browserSessions.js';
import { privateBrowserProxy } from './browserProxy.js';

let restarting = false;

function rendererDevOrigin(): string | undefined {
  return !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined;
}

/** Runs before app.ready and before restoring sessions, connectors or background work. */
export function installDesktopPrivacy(): void {
  const saved = desktopSettings.store.read();
  configurePrivacy({ ...saved.preferences, providers: saved.providers });
  if (saved.preferences.privateMode) {
    installPrivateNodeBoundary();
    const openExternal = shell.openExternal.bind(shell);
    const openPath = shell.openPath.bind(shell);
    shell.openExternal = async (...args) => { assertPrivateCapability('Opening external applications'); return openExternal(...args); };
    shell.openPath = async (...args) => { assertPrivateCapability('Opening files in external applications'); return openPath(...args); };
    // Remote names are resolved only by our checked proxy. This also disables speculative DNS.
    app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE localhost');
    app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
    app.commandLine.appendSwitch('disable-background-networking');
    app.commandLine.appendSwitch('dns-prefetch-disable');
    app.on('session-created', partition => guardPrivateSession(partition, rendererDevOrigin()));
  }
}

export async function startDesktopPrivacy(): Promise<void> {
  if (!privacyConfiguration().privateMode) return;
  try {
    app.configureHostResolver({ secureDnsMode: 'off', enableBuiltInResolver: false });
  } catch { /* ignore if unsupported on older Electron runtime */ }
  guardPrivateSession(session.defaultSession, rendererDevOrigin());
  if (privacyConfiguration().privateBrowserAccess !== 'blocked') {
    try { await privateBrowserProxy.start(); }
    catch (error) {
      // Browser sessions never receive their network grant unless the proxy is ready. Local work can continue.
      console.error('Private browser networking is unavailable; browser access remains blocked.', error);
    }
  }
}

/** A restart closes previous sockets, subprocesses and browser partitions before the policy is advertised as active. */
export function restartForPrivacyChange(): void {
  if (!privacyChangeRequiresRestart(desktopSettings.store.read().preferences)) return;
  restarting = true;
  app.relaunch();
  setImmediate(() => app.quit());
}

export function privacyChangeRequiresRestart(preferences: unknown): boolean {
  return JSON.stringify(privacyPreferencesSchema.parse(preferences)) !== JSON.stringify(privacyPreferencesSchema.parse(privacyConfiguration()));
}

export function assertPrivacyNotRestarting(): void {
  if (restarting) throw new Error('FlexCrew is restarting to apply the privacy settings.');
}
