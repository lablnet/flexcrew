/**
 * What the renderer sees of Server mode (`docs/server-agent.md`): log watches without their cursors,
 * and the saved machines a Server chat can start on.
 */
import type { LogWatchAlert } from '@flexcrew/core/services/server/logWatch/watchRules.js';

export interface LogWatchView {
  id: string;
  machineId: string;
  machine: string;
  /** The service or the file, as people say it. */
  source: string;
  kind: 'service' | 'file';
  phrases: string[];
  everyMinutes: number;
  enabled: boolean;
  lastCheckedAt?: string;
  lastError?: string;
}

export interface LogWatchesView {
  watches: LogWatchView[];
  /** Newest first. */
  alerts: LogWatchAlert[];
}
