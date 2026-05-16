import { z } from 'zod';
import { type TabTemplate, PaginationConfigSchema } from './datahub.js';

export interface BuilderRecordGroup {
  selector: string;
  xpath: string;
  relativeXPath: string;
  count: number;
}
export interface BrowserElementPick {
  id: string;
  url: string;
  documentId: number;
  baseUrl?: string;
  selector: string;
  tag: string;
  text: string;
  href?: string;
  src?: string;
  group?: BuilderRecordGroup;
}
export interface BuilderField {
  baseUrl?: string;
  parentId?: string;
  id: string;
  name: string;
  selector: string;
  dataType: 'text' | 'href' | 'src';
  sample: string;
  group?: BuilderRecordGroup;
}
export interface DataHubBuilderState {
  picking: boolean;
  sourceUrl?: string;
  detail?: { fieldId: string; url: string };
  selection?: BrowserElementPick;
  fields: BuilderField[];
  error?: string;
}
export const BuilderActionSchema = z.object({
  action: z.enum(['start', 'stop', 'add', 'remove', 'clear', 'open-link', 'return-source']),
  selectionId: z.string().max(100).optional(),
  fieldId: z.string().max(100).optional(),
  name: z.string().trim().min(1).max(80).optional(),
  dataType: z.enum(['text', 'href', 'src']).optional(),
});
export type BuilderAction = z.infer<typeof BuilderActionSchema>;
export const BuilderTemplateRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  scope: z.enum(['single', 'repeated']),
  includeRecorded: z.boolean().default(false),
  pagination: PaginationConfigSchema.optional(),
});
export type BuilderTemplateRequest = z.infer<typeof BuilderTemplateRequestSchema>;
export interface BuilderPreview {
  sourceUrl: string;
  templates: TabTemplate[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
}
