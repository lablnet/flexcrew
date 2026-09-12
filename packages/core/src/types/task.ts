export interface BackgroundTask {
  id: string;
  command: string;
  pid?: number;
  /** The folder the task was started in; the desktop shows and stops only the open chat's folder's tasks. Absent for older tasks and app sessions. */
  root?: string;
  status: 'running' | 'completed' | 'failed' | 'stopped';
}