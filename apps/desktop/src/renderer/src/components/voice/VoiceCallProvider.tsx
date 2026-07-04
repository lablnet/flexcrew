import type { ReactNode } from 'react';
import type { CrewCharacterId } from '@flexcrew/core/services/voice/index.js';
import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import { VoiceCallLauncherContext } from '../../contexts/VoiceCallContext.js';
import { useVoiceCallHost, type VoiceCallHostOptions } from '../../hooks/useVoiceCallHost.js';
import { VoiceCallOverlay } from './VoiceCallOverlay.js';

interface VoiceCallProviderProps extends VoiceCallHostOptions {
  children: ReactNode;
  character: CrewCharacterId;
  customAvatarDataUrl?: string;
  onApprove: (choice: ApprovalChoice) => void;
}

/**
 * Mounts Interactive Call Mode in its own subtree: provides the launcher context to composers
 * and renders the call overlay. `children` keep their identity, so call updates do not
 * re-render the app beneath.
 */
export function VoiceCallProvider({ children, character, customAvatarDataUrl, onApprove, ...hostOptions }: VoiceCallProviderProps) {
  const { call, launcher } = useVoiceCallHost(hostOptions);
  return (
    <VoiceCallLauncherContext.Provider value={launcher}>
      {children}
      <VoiceCallOverlay
        call={call}
        character={character}
        customAvatarDataUrl={customAvatarDataUrl}
        activeMode={String(hostOptions.activeMode ?? '')}
        pendingApproval={hostOptions.pendingApproval}
        onApprove={onApprove}
      />
    </VoiceCallLauncherContext.Provider>
  );
}
