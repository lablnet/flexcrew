/** Result of a synchronous host shell spawn (no execution tier). */
export interface SyncCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}