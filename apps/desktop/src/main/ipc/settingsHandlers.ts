import type { IpcHandle } from './ipcTypes.js';
import { syncScreenshotShortcut } from '../capture/captureHost.js';
import { syncFlexPilotShortcut, syncFlexPilotRemote } from '../flexPilot/flexPilotRuntime.js';
import { detectLocalAgents, installLinks } from '../localAgents/detection.js';
import { verifyLocalAgent } from '../localAgents/runner.js';
import { isLocalAgent, localAgentCatalog } from '@flexcrew/core/services/settings/types.js';
import { getConnectorCatalog } from '@flexcrew/core';
import { shell } from 'electron';
import { openExternalSafe } from '../safeExternal.js';
import { pickWorkspaceFolderDialog } from '../attachmentHandlers.js';
import { parentFromEvent } from '../dialogUtils.js';
import { desktopSettings } from '../settings/settingsService.js';
import { detectOllama } from '../settings/ollamaDetection.js';
import { IntegrationSettingsService } from '../settings/integrationSettings.js';
import {
  assertSettingsIdle,
  assertRestartIdle,
  prepareProviderSettings,
  publishSettingsState,
  getIntegrationRuntime,
  getCurrentWorkspaceRoot,
  reloadSettingsIntegrations,
  recheckBudgets,
} from '../agentHost.js';
import type { ProviderId, ProviderInput } from '@flexcrew/core/services/settings/types.js';
import type { McpSettingsInput } from '../../shared/types/settings.js';
import { refreshNativeVmStatus } from '@flexcrew/core/execution/nativeVmExecutor.js';
import { nativeRuntimeService } from '../vm/nativeRuntimeService.js';
import { crewWindowManager } from '../crew/crewWindow.js';
import { restartForPrivacyChange, privacyChangeRequiresRestart } from '../privacy/privacyHost.js';
import { assertPrivateCapability } from '@flexcrew/core/services/privacy/runtime.js';
import { privateBlockedSites } from '../privacy/blockedSites.js';

/** Every route goes through the application's existing sender validation. */
export function registerSettingsHandlers(
  handle: IpcHandle
): void {
  const integrations = new IntegrationSettingsService(
    getIntegrationRuntime,
    getCurrentWorkspaceRoot
  );
  handle('settings:vm-status', () => refreshNativeVmStatus());
  handle('settings:native-runtime', () => nativeRuntimeService.status());
  handle('settings:install-native-runtime', async () => {
    assertSettingsIdle();
    return nativeRuntimeService.install();
  });
  handle('settings:install-local-native-runtime', async event => {
    assertSettingsIdle();
    const folder = await pickWorkspaceFolderDialog(parentFromEvent(event), 'Select the native runtime build folder');
    if (!folder) return nativeRuntimeService.status();
    assertSettingsIdle();
    return nativeRuntimeService.install(folder);
  });
  handle('settings:start-native-runtime', async () => { assertSettingsIdle(); return nativeRuntimeService.start(); });
  handle('settings:stop-native-runtime', async () => { assertSettingsIdle(); return nativeRuntimeService.stop(); });
  handle('settings:get', () => {
    return desktopSettings.snapshot();
  });
  handle('settings:privacy-readiness', (_event, model: unknown) => {
    if (typeof model !== 'string' || model.length > 240) throw new Error('Choose a configured local model.');
    return desktopSettings.verifyPrivateModel(model);
  });
  handle('settings:privacy-blocked-sites', () => privateBlockedSites());
  handle(
    'settings:save-preferences',
    async (event, input: import('@flexcrew/core/services/settings/preferences.js').PreferencesInput) => {
      if (!input || typeof input !== 'object') throw new Error('Invalid preferences payload.');
      assertSettingsIdle();
      if (desktopSettings.privateModeNeedsVerification(input)) {
        if (typeof input.privateModel !== 'string' || input.privateModel.length > 240) {
          throw new Error('Choose a configured local model.');
        }
        const readiness = await desktopSettings.verifyPrivateModel(input.privateModel);
        if (!readiness.ready) throw new Error(readiness.message);
        assertSettingsIdle();
      }
      const restart = privacyChangeRequiresRestart(input);
      // The relaunch ends every chat, side chat, schedule and background task, so none may be mid-work.
      if (restart) assertRestartIdle();
      // A privacy transition must not reconnect integrations using the previous process policy.
      const result = desktopSettings.savePreferences(input, restart ? undefined : prepareProviderSettings);
      if (restart) { restartForPrivacyChange(); return result; }
      crewWindowManager.syncWithPreferences();
      syncScreenshotShortcut();
      syncFlexPilotShortcut();
      void syncFlexPilotRemote();
      recheckBudgets();
      publishSettingsState();
      event.sender.send('settings:changed');
      return result;
    }
  );
  handle('settings:save-provider', async (event, input: ProviderInput) => {
    assertSettingsIdle();
    // A key the provider refuses is not saved; the card shows why (`checkCredentials`).
    await desktopSettings.checkCredentials(input);
    assertSettingsIdle();
    const result = desktopSettings.save(input, prepareProviderSettings);
    publishSettingsState();
    event.sender.send('settings:changed');
    return result;
  });
  handle('settings:start-fresh-credentials', (event) => {
    assertSettingsIdle();
    const result = desktopSettings.startFreshCredentials();
    publishSettingsState();
    event.sender.send('settings:changed');
    return result;
  });
  handle('settings:local-agents', () => detectLocalAgents());
  handle('settings:local-agent-help', (_event, id: string) => {
    assertPrivateCapability('Opening an external app');
    if (!isLocalAgent(id)) throw new Error('Unknown local agent.');
    return shell.openExternal(installLinks[id]);
  });
  handle('settings:connect-local-agent', async (event, id: string) => {
    if (!isLocalAgent(id)) throw new Error('Unknown local agent.');
    assertSettingsIdle();
    await verifyLocalAgent(id);
    const discovered = await desktopSettings.models(id, undefined, undefined, true);
    assertSettingsIdle();
    const provider = localAgentCatalog.find((item) => item.id === id)!;
    const defaultModel =
      discovered.models.find((item) => item.id !== 'default')?.id ??
      discovered.models[0]?.id ??
      'default';
    const modelNames = Object.fromEntries(discovered.models.map((item) => [item.id, item.name]));
    const result = desktopSettings.save(
      {
        id,
        endpoint: provider.endpoint,
        model: defaultModel,
        modelNames,
        makeDefault: true,
        revision: desktopSettings.store.read().revision,
      },
      prepareProviderSettings
    );
    publishSettingsState();
    event.sender.send('settings:changed');
    return result;
  });
  handle(
    'settings:models',
    (_e, id: ProviderId, endpoint?: string, apiKey?: string, refresh?: boolean, workspaceId?: unknown) => {
      if (workspaceId !== undefined && (typeof workspaceId !== 'string' || workspaceId.length > 128)) throw new Error('Invalid workspace ID.');
      return desktopSettings.models(id, endpoint, apiKey, refresh, workspaceId);
    }
  );
  handle('settings:ollama', (_e, endpoint?: string) => detectOllama(endpoint));
  handle('settings:integrations', () => integrations.snapshot());
  handle('settings:connector-catalog', () => getConnectorCatalog());
  handle('settings:test-connector', async (_e, input: McpSettingsInput) => {
    return integrations.testServer(input);
  });
  handle('settings:authorize-connector', async (_e, name: string, revision: string) => {
    assertSettingsIdle();
    await integrations.authorize(name, revision, async (url) => { if (!(await openExternalSafe(url))) throw new Error('The sign-in address is not a web page.'); });
    assertSettingsIdle();
    await reloadSettingsIntegrations();
    return integrations.snapshot();
  });
  handle('settings:disconnect-connector', async (_e, name: string, revision: string) => {
    assertSettingsIdle();
    await integrations.disconnect(name, revision);
    await reloadSettingsIntegrations();
    return integrations.snapshot();
  });
  handle('settings:save-mcp', async (_e, input: McpSettingsInput) => {
    assertSettingsIdle();
    integrations.saveServer(input);
    await reloadSettingsIntegrations();
    return integrations.snapshot();
  });
  handle(
    'settings:remove-mcp',
    async (_e, name: string, scope: 'global' | 'local', revision: string) => {
      assertSettingsIdle();
      await integrations.removeServer(name, scope, revision);
      await reloadSettingsIntegrations();
      return integrations.snapshot();
    }
  );
  handle('settings:toggle-plugin', async (_e, root: string, enabled: boolean, revision: string) => {
    assertSettingsIdle();
    integrations.togglePlugin(root, enabled, revision);
    await reloadSettingsIntegrations();
    return integrations.snapshot();
  });
  handle('settings:reload-integrations', async () => {
    await reloadSettingsIntegrations();
    return integrations.snapshot();
  });
  handle('settings:add-plugin-directory', async (event) => {
    assertSettingsIdle();
    const directory = await pickWorkspaceFolderDialog(
      parentFromEvent(event),
      'Select a trusted plugin folder'
    );
    if (!directory) return integrations.snapshot();
    assertSettingsIdle();
    const settings = desktopSettings.store.read();
    desktopSettings.store.save(
      { ...settings, pluginDirs: [...new Set([...settings.pluginDirs, directory])] },
      settings.revision
    );
    await reloadSettingsIntegrations();
    return integrations.snapshot();
  });
  handle('settings:ollama-download', () => openExternalSafe('https://ollama.com/download'));
}
