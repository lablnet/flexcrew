import type { AgentApi } from '../../../shared/types/api.js';

/**
 * Typed IPC service boundary for DataHub UI hooks and components,
 * keeping `window.agentApi` access out of React components and pages.
 */
export const dataHubApi = {
  readAlert: (...args: Parameters<AgentApi['readDataHubAlert']>) =>
    window.agentApi.readDataHubAlert(...args),
  alertChanges: (...args: Parameters<AgentApi['dataHubAlertChanges']>) =>
    window.agentApi.dataHubAlertChanges(...args),
  openScheduleBrowser: (...args: Parameters<AgentApi['openDataHubScheduleBrowser']>) =>
    window.agentApi.openDataHubScheduleBrowser(...args),
  getDataset: (...args: Parameters<AgentApi['getDataHubDataset']>) =>
    window.agentApi.getDataHubDataset(...args),
  getTemplate: (...args: Parameters<AgentApi['getDataHubTemplate']>) =>
    window.agentApi.getDataHubTemplate(...args),
  getQualitySettings: (...args: Parameters<AgentApi['getDataHubQualitySettings']>) =>
    window.agentApi.getDataHubQualitySettings(...args),
  saveQualitySettings: (...args: Parameters<AgentApi['saveDataHubQualitySettings']>) =>
    window.agentApi.saveDataHubQualitySettings(...args),
  getTransformSettings: (...args: Parameters<AgentApi['getDataHubTransformSettings']>) =>
    window.agentApi.getDataHubTransformSettings(...args),
  saveTransformSettings: (...args: Parameters<AgentApi['saveDataHubTransformSettings']>) =>
    window.agentApi.saveDataHubTransformSettings(...args),
  canExportComparison: () => typeof window.agentApi?.exportComparison === 'function',
  exportComparison: (...args: Parameters<AgentApi['exportComparison']>) =>
    window.agentApi.exportComparison(...args),
  scheduleFields: (...args: Parameters<AgentApi['dataHubScheduleFields']>) =>
    window.agentApi.dataHubScheduleFields(...args),
  saveSchedule: (...args: Parameters<AgentApi['saveDataHubSchedule']>) =>
    window.agentApi.saveDataHubSchedule(...args),
  runSchedule: (...args: Parameters<AgentApi['runDataHubSchedule']>) =>
    window.agentApi.runDataHubSchedule(...args),
  cancelSchedule: (...args: Parameters<AgentApi['cancelDataHubSchedule']>) =>
    window.agentApi.cancelDataHubSchedule(...args),
  deleteSchedule: (...args: Parameters<AgentApi['deleteDataHubSchedule']>) =>
    window.agentApi.deleteDataHubSchedule(...args),
  builderAction: (...args: Parameters<AgentApi['dataHubBuilderAction']>) =>
    window.agentApi.dataHubBuilderAction(...args),
  browserControl: (...args: Parameters<AgentApi['dataHubBrowserControl']>) =>
    window.agentApi.dataHubBrowserControl(...args),
  getTemplateHistory: (...args: Parameters<AgentApi['getDataHubTemplateHistory']>) =>
    window.agentApi.getDataHubTemplateHistory(...args),
  reviewTemplate: (...args: Parameters<AgentApi['reviewDataHubTemplate']>) =>
    window.agentApi.reviewDataHubTemplate(...args),
  setBrowserOccluded: (...args: Parameters<AgentApi['dataHubBrowserOcclude']>) =>
    window.agentApi.dataHubBrowserOcclude(...args),
};
