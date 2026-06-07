import { AgentConfig } from '../../types/core.js';
import { getStorageProvider } from '../storage/factory.js';

export function resolveSessionName(
  config: AgentConfig,
  options: { continueLast?: boolean; resumeName?: string } = {}
): string {
  if (options.resumeName) return options.resumeName;
  if (options.continueLast) {
    const provider = config.storageProvider ?? getStorageProvider(config.projectRoot);
    const lastFromProvider = provider?.sessions?.getLastSession?.();
    if (typeof lastFromProvider === 'string' && lastFromProvider) return lastFromProvider;
  }
  return config.sessionName || 'default';
}