import {
  loadDesktopControlPermissions,
  normalizeAppIdentifier,
} from './appPermissionsStore.js';

/**
 * Apps that must never be controlled automatically without explicit per-action
 * human awareness (and are blocked by default to prevent credential theft or self-approval).
 */
export const DEFAULT_PROTECTED_APPS: readonly string[] = [
  '1password',
  'com.1password.1password',
  'bitwarden',
  'com.bitwarden.desktop',
  'keepassxc',
  'org.keepassxc.keepassxc',
  'keychain access',
  'com.apple.keychainaccess',
  'credential manager',
  'system settings',
  'system preferences',
  'com.apple.systempreferences',
  'com.flexcrew.desktop',
  'flexcrew',
];

export type AppAccessDecision =
  | { status: 'allowed'; reason: string }
  | { status: 'ask'; reason: string }
  | { status: 'blocked'; reason: string };

export interface AppTargetDescriptor {
  appName: string;
  appId?: string;
}

function matchesAny(target: AppTargetDescriptor, list: readonly string[]): boolean {
  const candidates = [target.appId, target.appName]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map(normalizeAppIdentifier);
  return candidates.some((c) => list.some((entry) => c === entry || c.includes(entry)));
}

/**
 * Evaluate whether FlexCrew may control the target desktop application.
 */
export function evaluateDesktopAppAccess(
  target: AppTargetDescriptor,
  options?: { allowAnyApp?: boolean }
): AppAccessDecision {
  const perms = loadDesktopControlPermissions();

  if (matchesAny(target, DEFAULT_PROTECTED_APPS)) {
    return {
      status: 'blocked',
      reason: `Control of protected security/settings app "${target.appName}" is blocked for safety.`,
    };
  }

  if (matchesAny(target, perms.blockedApps)) {
    return {
      status: 'blocked',
      reason: `"${target.appName}" is on your Desktop Control blocklist.`,
    };
  }

  if (matchesAny(target, perms.alwaysAllowedApps)) {
    return { status: 'allowed', reason: 'always-allowed-app' };
  }

  if (options?.allowAnyApp) {
    return { status: 'allowed', reason: 'allow-any-app-setting' };
  }

  return {
    status: 'ask',
    reason: `First-time desktop control for "${target.appName}" requires approval.`,
  };
}
