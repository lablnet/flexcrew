import type { MainView } from '../../../shared/types/workspace.js';

/** The modes the chat list offers. Server works on one saved remote machine (`docs/server-agent.md`). */
export type AgentTab = 'chat' | 'cowork' | 'code' | 'server';
export type ActiveTab = AgentTab | 'design' | 'diagram' | 'datahub';

export function isAgentTab(view: MainView): view is AgentTab {
  return view === 'chat' || view === 'cowork' || view === 'code' || view === 'server';
}

export function resolveActiveTab(mainView: MainView, agentTab: AgentTab): ActiveTab {
  if (mainView === 'design') return 'design';
  if (mainView === 'diagram') return 'diagram';
  if (mainView === 'datahub') return 'datahub';
  if (isAgentTab(mainView)) return mainView;
  return agentTab;
}

/** Tab a message is sent from; pages without their own agent tab fall back to Cowork. */
export function sendTabFor(mainView: MainView): ActiveTab {
  return resolveActiveTab(mainView, 'cowork');
}

export function isDedicatedPage(mainView: MainView): boolean {
  return mainView === 'projects' || mainView === 'schedule' || mainView === 'finance';
}
