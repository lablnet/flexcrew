export interface BackgroundTask {
  id: string;
  command: string;
  pid?: number;
  status: 'running' | 'completed' | 'failed' | 'stopped';
}

export const activeTasks = new Map<string, BackgroundTask>();
