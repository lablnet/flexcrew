import { z } from 'zod';
const fields = z
  .array(z.string().trim().min(1).max(150))
  .max(100)
  .refine((values) => new Set(values).size === values.length, 'Choose each field once.');
export const QualityRulesSchema = z
  .object({
    enabled: z.boolean().default(true),
    onFailure: z.enum(['block', 'warn']).default('block'),
    requiredFields: fields.default([]),
    urlFields: fields.default([]),
    allowRelativeUrls: z.boolean().default(false),
    detectDuplicates: z.boolean().default(true),
    minRows: z.number().int().min(0).max(2147483647).optional(),
    maxRows: z.number().int().min(0).max(2147483647).optional(),
  })
  .strict()
  .refine(
    (rules) =>
      rules.minRows === undefined || rules.maxRows === undefined || rules.minRows <= rules.maxRows,
    { message: 'Minimum rows must not exceed maximum rows.' }
  );
export type QualityRules = z.infer<typeof QualityRulesSchema>;
export type QualityRulesInput = z.input<typeof QualityRulesSchema>;
export type QualityCode = 'missing_required' | 'duplicate_row' | 'invalid_url' | 'row_count';
export interface QualityIssue {
  code: QualityCode;
  message: string;
  row?: number;
  field?: string;
  duplicateOf?: number;
}
export interface QualityReport {
  status: 'passed' | 'warning' | 'failed';
  rowCount: number;
  totalIssues: number;
  counts: Record<QualityCode, number>;
  issues: QualityIssue[];
  truncated: boolean;
  rules: QualityRules;
  checkedAt: string;
}
