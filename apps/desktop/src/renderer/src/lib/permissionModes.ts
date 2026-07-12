/** Menu copy for the permission modes. The rules themselves live in core `approvalPolicy.ts`. */
import { PERMISSION_MODES, permissionModeLabel } from '@flexcrew/core/services/agent/approvalPolicy.js';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';

export type PermissionModeIcon = 'hand' | 'pencil' | 'map' | 'shield' | 'flame';

export interface PermissionModeOption {
  mode: PermissionMode;
  /** Short label on the composer button. */
  label: string;
  title: string;
  description: string;
  icon: PermissionModeIcon;
}

const COPY: Record<PermissionMode, Omit<PermissionModeOption, 'mode' | 'label'>> = {
  ask: {
    title: 'Ask before acting',
    description: 'FlexCrew pauses so you can approve each action.',
    icon: 'hand',
  },
  'accept-edits': {
    title: 'Accept edits',
    description: 'File edits are applied without asking. Commands and deleting files still ask.',
    icon: 'pencil',
  },
  plan: {
    title: 'Plan first',
    description: 'FlexCrew only reads and plans. Nothing is changed until you approve the plan.',
    icon: 'map',
  },
  auto: {
    title: 'Auto',
    description: 'Edits are applied, and each command is checked first: low-risk ones run, anything else asks you. Commands are sent to the safety check model.',
    icon: 'shield',
  },
  act: {
    title: 'Act without asking',
    description: 'FlexCrew works without pausing, except for sensitive actions.',
    icon: 'flame',
  },
};

export const PERMISSION_MODE_OPTIONS: readonly PermissionModeOption[] = PERMISSION_MODES.map(mode => ({
  mode,
  label: permissionModeLabel(mode),
  ...COPY[mode],
}));

export function permissionModeOption(mode: PermissionMode | undefined): PermissionModeOption {
  return PERMISSION_MODE_OPTIONS.find(option => option.mode === mode) ?? PERMISSION_MODE_OPTIONS[0]!;
}
