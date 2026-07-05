import { describe, it, expect } from 'vitest';
import {
  KNOWN_APPROVAL_TYPES,
  HIGH_IMPACT_APPROVAL_TYPES,
  SENSITIVE_APPROVAL_TYPES,
  actModeMustAsk,
  approvalTypeLabel,
  canAlwaysAllow,
  isKnownApprovalType,
  requiresExplicitDecision,
} from '../../../src/services/agent/approvalPolicy.js';
import { canAnswerFromCrew } from '../../../src/services/crew/index.js';

describe('approvalPolicy', () => {
  it('refuses sensitive approvals from the Crew and as "always allow"', () => {
    for (const type of ['skill_network', 'integration_action', 'filesystem_access', 'app_control', 'web_browser']) {
      expect(SENSITIVE_APPROVAL_TYPES.has(type as never)).toBe(true);
      expect(canAnswerFromCrew(type)).toBe(false);
      expect(canAlwaysAllow(type)).toBe(false);
    }
  });

  it('keeps destructive and desktop-control approvals in the main window but rememberable', () => {
    for (const type of ['file_delete', 'desktop_control']) {
      expect(HIGH_IMPACT_APPROVAL_TYPES.has(type as never)).toBe(true);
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

describe('approval runtime rules (one source of truth)', () => {
  it('keeps the exact behaviour the hard-coded lists had', () => {
    // Previously in approval.ts / approvalChoice.ts: these never auto-approve.
    for (const type of ['skill_network', 'integration_action', 'filesystem_access', 'desktop_control', 'app_control', 'web_browser']) {
      expect(requiresExplicitDecision(type)).toBe(true);
    }
    for (const type of ['shell', 'file_write', 'file_edit', 'file_delete', 'dir_create', 'path_move', 'agent_handoff']) {
      expect(requiresExplicitDecision(type)).toBe(false);
    }
    // Previously in turns.ts: Act mode still asks for these.
    for (const type of ['file_delete', 'skill_network', 'integration_action', 'filesystem_access', 'desktop_control', 'app_control', 'web_browser']) {
      expect(actModeMustAsk(type)).toBe(true);
    }
    for (const type of ['shell', 'file_write', 'file_edit', 'dir_create', 'path_move', 'agent_handoff']) {
      expect(actModeMustAsk(type)).toBe(false);
    }
  });

  it('fails closed for unknown approval types', () => {
    expect(requiresExplicitDecision('brand_new_type')).toBe(true);
    expect(actModeMustAsk('brand_new_type')).toBe(true);
    expect(canAlwaysAllow('brand_new_type')).toBe(false);
  });
});
