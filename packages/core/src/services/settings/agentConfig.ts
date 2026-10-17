import type { AgentConfig } from '../../types/core.js';
import { DEFAULT_AGENT_CONFIG } from '../../agent/constants.js';
import { effortToTemperature } from '../../config/effort.js';
import { resolveModelContext } from '../../config/modelContext.js';
import { isLocalAgent, type AppSettings } from './types.js';
import { enabledModelChoices } from './chatModel.js';

/** Desktop configuration is exclusively saved settings. CLI env loading remains independent. */
export function desktopAgentConfig(settings: AppSettings, projectRoot: string): AgentConfig {
  const p = settings.preferences;
  const provider = settings.providers.find(item => item.id === (p.privateMode ? p.privateModel.split(':')[0] : settings.defaultProvider));
  const model = p.privateMode ? p.privateModel : provider && provider.enabledModels?.length !== 0 ? `${provider.id}:${provider.model}` : 'openai:setup-required';
  const modelName = p.privateMode && p.privateModel.includes(':') ? p.privateModel.slice(p.privateModel.indexOf(':') + 1) : provider?.model;
  return {
    ...DEFAULT_AGENT_CONFIG, model, projectRoot,
    stream: p.stream, showTokenUsage: p.showTokenUsage, persistHistory: p.persistHistory,
    verbose: p.verbose, respectGitignore: p.respectGitignore, permissionMode: p.permissionMode, safetyCheckModel: p.privateMode ? model : p.safetyCheckModel || undefined,
    exploreModel: p.privateMode ? model : p.exploreModel || undefined, offeredModels: p.privateMode ? [model] : enabledModelChoices(settings).map(choice => choice.id),
    autoApproveEdits: p.autoApproveEdits, autoApproveShell: p.autoApproveShell,
    supervisorEnabled: p.supervisorEnabled && !(provider && isLocalAgent(provider.id)), autoCompact: p.autoCompact, agentMemory: p.agentMemory, worktreeBranchPrefix: p.worktreeBranchPrefix, toolsOnDemand: p.toolsOnDemand,
    autoCompactThreshold: p.autoCompactThreshold, extraDirs: p.extraDirs,
    connectedDirs: p.connectedDirs,
    temperature: effortToTemperature(p.effort ?? undefined) ?? p.temperature,
    ...resolveModelContext(model, modelName ? provider?.modelContextWindows?.[modelName] : undefined, p.contextWindow),
    maxTokens: p.maxTokens ?? undefined, maxTurns: p.maxTurns ?? undefined,
    maxBudgetUsd: p.maxBudgetUsd ?? undefined, effort: p.effort ?? undefined,
    appendSystemPrompt: p.appendSystemPrompt || undefined,
    allowedTools: p.allowedTools.length ? p.allowedTools : undefined,
    disallowedTools: p.disallowedTools.length ? p.disallowedTools : undefined,
    agentMode: p.defaultMode, pluginDirs: settings.pluginDirs,
    desktopControlEnabled: !p.privateMode && p.desktopControlEnabled,
    desktopControlFocusMode: p.desktopControlFocusMode,
    desktopControlAllowAnyApp: p.desktopControlAllowAnyApp,
    desktopControlAdapter: p.desktopControlAdapter,
  };
}
