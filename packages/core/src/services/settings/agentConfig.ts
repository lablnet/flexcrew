import type { AgentConfig } from '../../types/core.js';
import { DEFAULT_AGENT_CONFIG } from '../../agent/constants.js';
import { effortToTemperature } from '../../config/effort.js';
import { resolveModelContext } from '../../config/modelContext.js';
import { isLocalAgent, type AppSettings } from './types.js';
import { enabledModelChoices } from './chatModel.js';

/** Desktop configuration is exclusively saved settings. CLI env loading remains independent. */
export function desktopAgentConfig(settings: AppSettings, projectRoot: string): AgentConfig {
  const p = settings.preferences;
  const provider = settings.providers.find(item => item.id === settings.defaultProvider);
  const model = provider && provider.enabledModels?.length !== 0 ? `${provider.id}:${provider.model}` : 'openai:setup-required';
  return {
    ...DEFAULT_AGENT_CONFIG, model, projectRoot,
    stream: p.stream, showTokenUsage: p.showTokenUsage, persistHistory: p.persistHistory,
    verbose: p.verbose, respectGitignore: p.respectGitignore, permissionMode: p.permissionMode, safetyCheckModel: p.safetyCheckModel || undefined,
    exploreModel: p.exploreModel || undefined, offeredModels: enabledModelChoices(settings).map(choice => choice.id),
    autoApproveEdits: p.autoApproveEdits, autoApproveShell: p.autoApproveShell,
    supervisorEnabled: p.supervisorEnabled && !(provider && isLocalAgent(provider.id)), autoCompact: p.autoCompact, agentMemory: p.agentMemory, worktreeBranchPrefix: p.worktreeBranchPrefix, toolsOnDemand: p.toolsOnDemand,
    autoCompactThreshold: p.autoCompactThreshold, extraDirs: p.extraDirs,
    connectedDirs: p.connectedDirs,
    temperature: effortToTemperature(p.effort ?? undefined) ?? p.temperature,
    ...resolveModelContext(model, provider?.modelContextWindows?.[provider.model], p.contextWindow),
    maxTokens: p.maxTokens ?? undefined, maxTurns: p.maxTurns ?? undefined,
    maxBudgetUsd: p.maxBudgetUsd ?? undefined, effort: p.effort ?? undefined,
    appendSystemPrompt: p.appendSystemPrompt || undefined,
    allowedTools: p.allowedTools.length ? p.allowedTools : undefined,
    disallowedTools: p.disallowedTools.length ? p.disallowedTools : undefined,
    agentMode: p.defaultMode, pluginDirs: settings.pluginDirs,
    desktopControlEnabled: p.desktopControlEnabled,
    desktopControlFocusMode: p.desktopControlFocusMode,
    desktopControlAllowAnyApp: p.desktopControlAllowAnyApp,
    desktopControlAdapter: p.desktopControlAdapter,
  };
}
