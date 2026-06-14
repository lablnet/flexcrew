import type { MainView } from '../../../shared/types/workspace.js';

export type AgentTab = 'chat' | 'cowork' | 'code';
export type ActiveTab = AgentTab | 'design' | 'diagram' | 'datahub';

export function isAgentTab(view: MainView): view is AgentTab {
  return view === 'chat' || view === 'cowork' || view === 'code';
}

export function resolveActiveTab(mainView: MainView, agentTab: AgentTab): ActiveTab {
  if (mainView === 'design') return 'design';
  if (mainView === 'diagram') return 'diagram';
  if (mainView === 'datahub') return 'datahub';
  if (isAgentTab(mainView)) return mainView;
  return agentTab;
}

export function isDedicatedPage(mainView: MainView): boolean {
  return mainView === 'projects' || mainView === 'schedule' || mainView === 'finance';
}
