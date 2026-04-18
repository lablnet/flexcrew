import { describe, it, expect } from 'vitest';
import {
  normalizeToolResult,
  normalizeToolInput,
  toolInputLabel,
  shouldShowFileDiff,
  shouldShowToolOutput,
  toolActionLabel,
  isFileChangeResult,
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

  it('detects non-diff tool output for collapsible rendering', () => {
    expect(shouldShowToolOutput('read_file', '``` src/a.ts\nconst x = 1\n```')).toBe(true);
    expect(shouldShowToolOutput('run_shell', 'STDOUT:\nok')).toBe(true);
    expect(shouldShowToolOutput('write_file', '[OK] Wrote example/a.py')).toBe(false);
    expect(shouldShowToolOutput('list_files', '')).toBe(false);
    expect(shouldShowToolOutput(
      'start_background_task',
      '[OK] Started background task: task_123 (PID: 1).',
    )).toBe(true);
    expect(shouldShowFileDiff(
      'start_background_task',
      '[OK] Started background task: task_123 (PID: 1).',
    )).toBe(false);
  });

  it('does not treat generic [OK] messages as file diffs', () => {
    expect(isFileChangeResult('[OK] Started background task: task_123')).toBe(false);
    expect(isFileChangeResult('[OK] Terminated background task: task_123')).toBe(false);
    expect(isFileChangeResult('[OK] Wrote src/foo.ts (12 chars)')).toBe(true);
  });

  it('formats human-readable tool action labels', () => {
    expect(toolActionLabel('read_file')).toBe('Read');
    expect(toolActionLabel('list_files')).toBe('List files');
    expect(toolActionLabel('text_search')).toBe('Text search');
  });

  it('parses JSON string tool input', () => {
    const args = normalizeToolInput('{"path":"src/main.ts"}');
    expect(args.path).toBe('src/main.ts');
  });
});