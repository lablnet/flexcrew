import { describe, expect, it, vi } from 'vitest';

vi.mock('../settings/settingsService.js', () => ({
  desktopSettings: { store: { read: () => ({ preferences: { crewCharacterId: 'spark' } }) } },
}));
vi.mock('../crew/crewAvatar.js', () => ({ loadManagedAvatarDataUrl: () => undefined }));

const { voicePresenceBus } = await import('./presenceBus.js');
const { parseCrewAction } = await import('../ipc/voiceSchemas.js');

describe('the presence bus and Flex Pilot', () => {
  it('shows a running task as the Crew\'s status and working mood', () => {
    voicePresenceBus.setFlexPilot({ status: 'Flex Pilot: Working in Notes', activity: 'Working in Notes', waiting: false });
    const snap = voicePresenceBus.snapshot();
    expect(snap.flexPilot).toEqual({ status: 'Flex Pilot: Working in Notes', waiting: false });
    expect(snap.statusText).toBe('Flex Pilot: Working in Notes');
    expect(snap.mood).toBe('tool_running');
  });

  it('shows a waiting question even during a call, without making it a Crew approval', () => {
    voicePresenceBus.updateVoice({ callActive: true, callPhase: 'listening', callStatusText: 'Listening' });
    voicePresenceBus.setFlexPilot({ status: 'Flex Pilot: Waiting for your answer', activity: 'Waiting for your answer', waiting: true });
    const snap = voicePresenceBus.snapshot();
    expect(snap.statusText).toBe('Flex Pilot: Waiting for your answer');
    expect(snap.mood).toBe('awaiting_approval');
    // The question is answered in the app: the Crew never gets it as an approval it could answer.
    expect(snap.pendingApproval).toBeNull();
    voicePresenceBus.updateVoice({ callActive: false });
  });

  it('forgets the run when it ends', () => {
    voicePresenceBus.setFlexPilot(null);
    const snap = voicePresenceBus.snapshot();
    expect(snap.flexPilot).toBeNull();
    expect(snap.statusText).toBe('Ready');
  });

  it('lets the Crew ask to stop Flex Pilot and nothing else new', () => {
    expect(parseCrewAction('stop-flex-pilot')).toBe('stop-flex-pilot');
    expect(parseCrewAction('open-flex-pilot')).toBe('open-flex-pilot');
    expect(() => parseCrewAction('start-flex-pilot')).toThrow('Unknown Crew action.');
  });
});
