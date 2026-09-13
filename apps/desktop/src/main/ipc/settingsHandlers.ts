import { syncScreenshotShortcut } from '../capture/captureHost.js';
import { detectLocalAgents, installLinks } from '../localAgents/detection.js';
import { verifyLocalAgent } from '../localAgents/runner.js';
import { isLocalAgent, localAgentCatalog } from '@flexcrew/core/services/settings/types.js';
import { getConnectorCatalog } from '@flexcrew/core';
import { shell, type IpcMainInvokeEvent } from 'electron';
import { openExternalSafe } from '../safeExternal.js';
import { pickWorkspaceFolderDialog } from '../attachmentHandlers.js';
import { parentFromEvent } from '../dialogUtils.js';
import { desktopSettings } from '../settings/settingsService.js';
import { detectOllama } from '../settings/ollamaDetection.js';
import { IntegrationSettingsService } from '../settings/integrationSettings.js';
import {
  assertSettingsIdle,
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

/** Every route goes through the application's existing sender validation. */
export function registerSettingsHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void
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
  handle(
    'settings:save-preferences',
    (event, input: import('@flexcrew/core/services/settings/preferences.js').PreferencesInput) => {
      assertSettingsIdle();
      const result = desktopSettings.savePreferences(input, prepareProviderSettings);
      crewWindowManager.syncWithPreferences();
      syncScreenshotShortcut();
      recheckBudgets();
      publishSettingsState();
      event.sender.send('settings:changed');
      return result;
    }
  );
  handle('settings:save-provider', (event, input: ProviderInput) => {
    assertSettingsIdle();
    const result = desktopSettings.save(input, prepareProviderSettings);
    publishSettingsState();
    event.sender.send('settings:changed');
    return result;
  });
  handle('settings:local-agents', () => detectLocalAgents());
  handle('settings:local-agent-help', (_event, id: string) => {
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
    (_e, id: ProviderId, endpoint?: string, apiKey?: string, refresh?: boolean) =>
      desktopSettings.models(id, endpoint, apiKey, refresh)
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
  handle('settings:ollama-download', () => shell.openExternal('https://ollama.com/download'));
}
