import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { canResearch } from '@flexcrew/core/services/research/researchMode.js';

/** Research can be turned on in Chat, Code and Cowork chats, not while a schedule's run is shown. */
export function researchAvailable(mode: AgentMode | undefined, viewingScheduleRun: boolean): boolean {
  return canResearch(mode) && !viewingScheduleRun;
}

export const RESEARCH_COPY = {
  menuItem: 'Research',
  menuHint: 'Searches the web in depth and cites sources',
  chip: 'Research',
  chipTitle: 'Research is on: replies search the web in depth and cite their sources. It can take a few minutes.',
  turnOff: 'Turn off Research',
} as const;
