import { describe, it, expect } from 'vitest';
import {
  KNOWN_APPROVAL_TYPES,
  MAIN_WINDOW_ONLY_APPROVAL_TYPES,
  SENSITIVE_APPROVAL_TYPES,
  approvalTypeLabel,
  canAlwaysAllow,
  canAnswerFromCrew,
  isKnownApprovalType,
} from '../../../src/services/voice/approvalPolicy.js';

describe('approvalPolicy', () => {
  it('refuses sensitive approvals from the Crew and as "always allow"', () => {
    for (const type of ['skill_network', 'integration_action', 'filesystem_access']) {
      expect(SENSITIVE_APPROVAL_TYPES.has(type as never)).toBe(true);
      expect(canAnswerFromCrew(type)).toBe(false);
      expect(canAlwaysAllow(type)).toBe(false);
    }
  });

  it('keeps destructive and desktop-control approvals in the main window but rememberable', () => {
    for (const type of ['file_delete', 'desktop_control']) {
      expect(MAIN_WINDOW_ONLY_APPROVAL_TYPES.has(type as never)).toBe(true);
      expect(canAnswerFromCrew(type)).toBe(false);
      expect(canAlwaysAllow(type)).toBe(true);
    }
  });

  it('allows ordinary approvals from the Crew', () => {
    for (const type of ['shell', 'file_write', 'file_edit', 'dir_create', 'path_move', 'agent_handoff']) {
      expect(canAnswerFromCrew(type)).toBe(true);
      expect(canAlwaysAllow(type)).toBe(true);
    }
  });

  it('fails closed for unknown or malformed types', () => {
    for (const type of ['', 'approval', 'SHELL', 'shell ', '__proto__', 'constructor', 'toString']) {
      expect(isKnownApprovalType(type)).toBe(false);
      expect(canAnswerFromCrew(type)).toBe(false);
      expect(canAlwaysAllow(type)).toBe(false);
    }
    expect(isKnownApprovalType(42)).toBe(false);
  });

  it('labels every known type in plain language', () => {
    for (const type of KNOWN_APPROVAL_TYPES) expect(approvalTypeLabel(type)).not.toBe('Action');
    expect(approvalTypeLabel('mystery')).toBe('Action');
  });
});
