import { describe, expect, it } from 'vitest';
import { mayRunAlongside, PARALLEL_READ_TOOLS } from '../../../src/services/mcp/turnServer.js';

describe('tool calls a local CLI may run at the same time', () => {
  it('lets reads run together, and anything else only alone', () => {
    expect(mayRunAlongside([], false)).toBe(true);
    expect(mayRunAlongside([{ readOnly: true }], true)).toBe(true);
    expect(mayRunAlongside([{ readOnly: true }], false)).toBe(false);
    expect(mayRunAlongside([{ readOnly: false }], true)).toBe(false);
  });

  it('counts only tools that find and read as reads', () => {
    for (const name of ['read_file', 'text_search', 'glob_find', 'list_files', 'project_tree', 'git_diff']) {
      expect(PARALLEL_READ_TOOLS.has(name)).toBe(true);
    }
    for (const name of ['write_file', 'edit_file', 'run_shell', 'start_session', 'ask_multiple_choice', 'web_search', 'preview_start']) {
      expect(PARALLEL_READ_TOOLS.has(name)).toBe(false);
    }
  });
});
