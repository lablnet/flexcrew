import type { AgentMode } from '../../types/agent.js';

/** Built-in Desktop Crew characters, plus `custom` for the user's own picture. */
export type CrewCharacterId = 'spark' | 'bolt' | 'hoot' | 'sprout' | 'custom';

/** Map an active FlexCrew workspace mode to its matching Crew character when mode-aware Crew is enabled. */
export function crewCharacterForMode(mode: AgentMode | string | undefined): CrewCharacterId {
  switch (mode) {
    case 'build':
      return 'bolt';
    case 'cowork':
      return 'hoot';
    case 'design':
    case 'diagram':
      return 'sprout';
    default:
      return 'spark';
  }
}
