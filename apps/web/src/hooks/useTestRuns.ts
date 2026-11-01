import { useCallback, useState } from 'react';
import { summarizeTestOutput } from '../lib/gitStatus.js';
import { errorMessage } from './useAsync.js';
import type { WorkspaceFilesApi } from './useWorkspaceFiles.js';

export interface TestRun { id: number; command: string; ok: boolean; timedOut: boolean; summary: string | null; output: string; at: string }
const MAX_RUNS = 10;

/** Runs a test command in the sandbox and keeps the last few results. */
export function useTestRuns(files: Pick<WorkspaceFilesApi, 'run' | 'running'>) {
  const [command, setCommand] = useState('npm test');
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async () => {
    const line = command.trim();
    if (!line || files.running) return;
    setError(null);
    try {
      const result = await files.run(line);
      if (!result) return;
      const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
      setRuns((prev) => [{
        id: (prev[0]?.id ?? 0) + 1, command: line, ok: result.exitCode === 0 && !result.timedOut, timedOut: result.timedOut,
        summary: summarizeTestOutput(output), output: output.slice(-20_000), at: new Date().toISOString(),
      }, ...prev].slice(0, MAX_RUNS));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [command, files]);

  return { command, setCommand, runs, running: files.running, error, run };
}
