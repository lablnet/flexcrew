import { describe, expect, it } from 'vitest';
import { PERMISSION_MODE_OPTIONS, permissionModeOption } from './permissionModes.js';

describe('permission mode menu', () => {
  it('lists the five modes in order with a label, title and description', () => {
    expect(PERMISSION_MODE_OPTIONS.map(o => o.mode)).toEqual(['ask', 'accept-edits', 'plan', 'auto', 'act']);
    expect(PERMISSION_MODE_OPTIONS.map(o => o.label)).toEqual(['Ask', 'Accept edits', 'Plan', 'Auto', 'Act']);
    for (const option of PERMISSION_MODE_OPTIONS) {
      expect(option.title.length).toBeGreaterThan(3);
      expect(option.description.endsWith('.')).toBe(true);
    }
  });

  it('falls back to Ask for a missing or unknown mode', () => {
    expect(permissionModeOption(undefined).mode).toBe('ask');
    expect(permissionModeOption('nope' as never).mode).toBe('ask');
    expect(permissionModeOption('plan').icon).toBe('map');
  });
});
