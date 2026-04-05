import { SerializedMessage } from './session.js';

export interface CheckpointMeta {
  id: string;
  label: string;
  createdAt: string;
  fileCount: number;
}

export interface Checkpoint {
  id: string;
  label: string;
  createdAt: string;
  messages: SerializedMessage[];
  files: Record<string, string>;
}