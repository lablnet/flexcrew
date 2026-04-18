import { describe, it, expect } from 'vitest';
import {
  normalizeToolResult,
  normalizeToolInput,
  toolInputLabel,
  shouldShowFileDiff,
} from '../../../src/utils/toolResult.js';

describe('toolResult utilities', () => {
  it('extracts string content from ToolMessage-like objects', () => {
    const output = {
      content: '[OK] Wrote example/hello.py\n\n```diff\n+hello\n```',
    };
    expect(normalizeToolResult(output)).toContain('[OK] Wrote example/hello.py');
  });

  it('unwraps nested tool args', () => {
    const label = toolInputLabel({
      name: 'write_file',
      args: { path: 'example/hello.py' },
    });
    expect(label).toBe('example/hello.py');
  });

  it('detects edit tools for diff rendering', () => {
    expect(shouldShowFileDiff('write_file', '[OK] Wrote example/a.py')).toBe(true);
    expect(shouldShowFileDiff('list_files', 'file1.ts')).toBe(false);
    expect(shouldShowFileDiff('write_file', '[object Object]')).toBe(false);
  });

  it('parses JSON string tool input', () => {
    const args = normalizeToolInput('{"path":"src/main.ts"}');
    expect(args.path).toBe('src/main.ts');
  });
});