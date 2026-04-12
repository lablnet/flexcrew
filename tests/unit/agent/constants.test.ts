import { describe, it, expect } from 'vitest';
import { EDIT_TOOLS, DEFAULT_AGENT_CONFIG } from '../../../src/agent/constants.js';

describe('agent constants', () => {
  it('lists all edit tool names', () => {
    expect(EDIT_TOOLS).toContain('write_file');
    expect(EDIT_TOOLS).toContain('edit_file');
    expect(EDIT_TOOLS).toHaveLength(4);
  });

  it('provides sensible default agent config', () => {
    expect(DEFAULT_AGENT_CONFIG.model).toContain('claude');
    expect(DEFAULT_AGENT_CONFIG.temperature).toBe(0.2);
    expect(DEFAULT_AGENT_CONFIG.autoApproveEdits).toBe(false);
    expect(DEFAULT_AGENT_CONFIG.respectGitignore).toBe(true);
    expect(DEFAULT_AGENT_CONFIG.theme).toBe('classic');
  });
});