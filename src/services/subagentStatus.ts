export type SubagentPhase = 'idle' | 'running' | 'done' | 'error';

export interface SubagentStatus {
  phase: SubagentPhase;
  task?: string;
  startedAt?: string;
  finishedAt?: string;
}

let status: SubagentStatus = { phase: 'idle' };

export function getSubagentStatus(): SubagentStatus {
  return { ...status };
}

export function setSubagentRunning(task: string): void {
  status = {
    phase: 'running',
    task: task.slice(0, 80),
    startedAt: new Date().toISOString(),
  };
}

export function setSubagentDone(): void {
  status = {
    ...status,
    phase: 'done',
    finishedAt: new Date().toISOString(),
  };
}

export function setSubagentError(): void {
  status = {
    ...status,
    phase: 'error',
    finishedAt: new Date().toISOString(),
  };
}

export function resetSubagentStatus(): void {
  status = { phase: 'idle' };
}

export function formatSubagentStatusLabel(): string {
  switch (status.phase) {
    case 'running':
      return `subagent: ${status.task || 'working...'}`;
    case 'done':
      return 'subagent: finished';
    case 'error':
      return 'subagent: failed';
    default:
      return 'ready';
  }
}