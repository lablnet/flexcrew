/**
 * The desktop's per-chat runtimes: each chat's `AgentScope`, usage and budget gate, with one
 * provider limiter, one per-day usage file and one per-chat usage file for the whole app. The scope is attached to the
 * chat's agent when it is booted (`session.ts`).
 */
import { join } from 'node:path';
import { Notification } from 'electron';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';
import { SessionRuntimeRegistry } from '@flexcrew/core/agent/sessionRuntime.js';
import { DailyUsageStore } from '@flexcrew/core/services/budget/dailyUsageStore.js';
import { SessionUsageStore } from '@flexcrew/core/services/budget/sessionUsageStore.js';
import { describeBudgetBreach, raisedLimit, withCostCap, type BudgetKey, type UsageLimits } from '@flexcrew/core/services/budget/usageBudget.js';
import type { DesktopPreferences } from '@flexcrew/core/services/settings/preferences.js';
import { PILOT_USAGE_KEY } from '@flexcrew/core/services/flexPilot/product.js';
import { desktopSettings } from '../settings/settingsService.js';
import { getPrimaryWindow } from '../windowRegistry.js';

/** The four limits from Settings in the shape the budget rules use. */
export function limitsFromPreferences(preferences: Pick<DesktopPreferences, 'chatTokenLimit' | 'chatCostLimitUsd' | 'dailyTokenLimit' | 'dailyCostLimitUsd'>): UsageLimits {
  return {
    sessionTokens: preferences.chatTokenLimit,
    sessionUsd: preferences.chatCostLimitUsd,
    dayTokens: preferences.dailyTokenLimit,
    dayUsd: preferences.dailyCostLimitUsd,
  };
}

const listeners = new Set<(sessionName: string) => void>();

/** Called when a chat's usage, pause or provider wait changes. */
export function onSessionRuntimeChange(listener: (sessionName: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let registry: SessionRuntimeRegistry | null = null;
let dayUsage: DailyUsageStore | null = null;
/** Spending caps that belong to one chat (an unattended triggered run), on top of the Settings limits. */
const costCaps = new Map<string, number>();

/** Give a chat a cap of its own (null removes it). A chat at its cap waits at the gate like any chat at a limit. */
export function setSessionCostCap(sessionName: string, usd: number | null): void {
  if (usd && usd > 0) costCaps.set(sessionName, usd); else costCaps.delete(sessionName);
}

/** What the chat has used so far, in estimated dollars. */
export function sessionUsageUsd(sessionName: string): number {
  return sessionRuntimes().get(sessionName)?.usage.usd ?? 0;
}

/** Created on first use, after the app knows its data folder. */
export function sessionRuntimes(): SessionRuntimeRegistry {
  if (!registry) {
    dayUsage = new DailyUsageStore(join(getFlexCrewHome(), 'usage', 'daily.json'));
    registry = new SessionRuntimeRegistry({
      dayUsage,
      // Kept on disk so "used by this chat" and the per-chat limits do not start again at zero after a restart.
      sessionUsage: new SessionUsageStore(join(getFlexCrewHome(), 'usage', 'sessions.json')),
      // Flex Pilot's calls only count: its runs check today's limits themselves and end at one,
      // because a run never waits at the gate for a chat's Resume (`flexPilot/pilotModels.ts`).
      limits: sessionName => (sessionName === PILOT_USAGE_KEY ? {} : withCostCap(limitsFromPreferences(desktopSettings.store.read().preferences), costCaps.get(sessionName))),
      onChange: sessionName => listeners.forEach(listener => listener(sessionName)),
      onPaused: (_sessionName, breach) => {
        // The pause shows in the chat; a notification is only for when the app is not in front.
        if (getPrimaryWindow()?.isFocused() || !Notification.isSupported()) return;
        new Notification({ title: 'FlexCrew paused a chat', body: describeBudgetBreach(breach) }).show();
      },
    });
  }
  return registry;
}

export function todayUsage() {
  sessionRuntimes();
  return dayUsage!.today();
}

const LIMIT_PREFERENCE: Record<BudgetKey, 'chatTokenLimit' | 'chatCostLimitUsd' | 'dailyTokenLimit' | 'dailyCostLimitUsd'> = {
  sessionTokens: 'chatTokenLimit',
  sessionUsd: 'chatCostLimitUsd',
  dayTokens: 'dailyTokenLimit',
  dayUsd: 'dailyCostLimitUsd',
};

/**
 * "Raise limit" on a paused chat: the limit that paused it is raised in Settings (see
 * `raisedLimit`) and every chat that is now within its limits continues. Returns the new value,
 * or null when the chat is not paused. Only these four numbers are written, so this is safe
 * while a turn is running (the general settings save is not).
 */
export function raiseReachedLimit(sessionName: string): number | null {
  const breach = sessionRuntimes().get(sessionName)?.gate.paused;
  if (!breach) return null;
  const settings = desktopSettings.store.read();
  const next = raisedLimit(breach);
  desktopSettings.store.save({ ...settings, preferences: { ...settings.preferences, [LIMIT_PREFERENCE[breach.key]]: next } }, settings.revision);
  sessionRuntimes().recheckAll();
  return next;
}
