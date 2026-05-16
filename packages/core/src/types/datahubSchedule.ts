import { z } from 'zod';

export const DataHubScheduleInputSchema = z.object({
  templateId: z.string().min(1).max(150),
  frequency: z.enum(['daily', 'weekdays', 'weekly']),
  time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Choose a time in HH:MM format.'),
  timezone: z
    .string()
    .min(1)
    .max(100)
    .refine((value) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, 'Choose a valid IANA timezone.'),
  weekday: z.number().int().min(0).max(6).default(1),
  keyField: z.string().trim().min(1).max(120),
  enabled: z.boolean(),
  useCurrentSession: z.boolean().default(false),
  expectedUpdatedAt: z.string().optional(),
});
export type DataHubScheduleInput = z.infer<typeof DataHubScheduleInputSchema>;
export type DataHubScheduleStatus =
  | 'idle'
  | 'running'
  | 'waiting'
  | 'baseline'
  | 'unchanged'
  | 'changed'
  | 'error'
  | 'cancelled'
  | 'interrupted';
export interface DataHubSchedule {
  id: string;
  templateId: string;
  name: string;
  sessionName: string;
  frequency: DataHubScheduleInput['frequency'];
  time: string;
  timezone: string;
  weekday: number;
  keyField: string;
  enabled: boolean;
  datasetId?: string;
  baselineRunId?: string;
  lastRunId?: string;
  lastRunAt?: string;
  lastStatus: DataHubScheduleStatus;
  lastMessage?: string;
  lastErrorHash?: string;
  lastQualityHash?: string;
  activeToken?: string;
  lastSlot?: string;
  createdAt: string;
  updatedAt: string;
}
export interface DataHubChangeCounts {
  added: number;
  removed: number;
  updated: number;
}
export interface DataHubScheduleAlert {
  id: string;
  scheduleId: string;
  templateId: string;
  name: string;
  kind: 'changes' | 'error' | 'attention' | 'quality';
  message: string;
  datasetId?: string;
  runId?: string;
  baselineRunId?: string;
  keyField?: string;
  counts?: DataHubChangeCounts;
  createdAt: string;
  readAt?: string;
}
export interface DataHubRecordChanges {
  counts: DataHubChangeCounts;
  added: Array<Record<string, unknown>>;
  removed: Array<Record<string, unknown>>;
  updated: Array<{ key: string; before: Record<string, unknown>; after: Record<string, unknown> }>;
}
