/**
 * A locally stored scheduled task definition.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface ScheduledTask {
  id: string;
  name: string;
  prompt: string;
  cron: string;
  agentMode: 'build' | 'cowork';
  enabled: boolean;
  createdAt: string;
}