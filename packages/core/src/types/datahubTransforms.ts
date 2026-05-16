import { z } from 'zod';

export const TransformOpTypeEnum = z.enum([
  'parse_number',
  'strip_whitespace',
  'lowercase',
  'uppercase',
  'regex_extract',
  'replace',
  'default_value',
]);

export type TransformOpType = z.infer<typeof TransformOpTypeEnum>;

export const FieldTransformOpSchema = z.object({
  op: TransformOpTypeEnum,
  pattern: z.string().optional(),
  group: z.number().int().min(0).default(1).optional(),
  replacement: z.string().default('').optional(),
  isRegex: z.boolean().default(false).optional(),
  fallback: z.union([z.string(), z.number(), z.boolean()]).optional(),
  decimalSeparator: z.enum(['.', ',']).default('.').optional(),
});

export type FieldTransformOp = z.infer<typeof FieldTransformOpSchema>;

export const FieldTransformRuleSchema = z.object({
  field: z.string().min(1),
  transforms: z.array(FieldTransformOpSchema).min(1),
});

export type FieldTransformRule = z.infer<typeof FieldTransformRuleSchema>;

export const TemplateTransformsSchema = z.object({
  enabled: z.boolean().default(true),
  rules: z.array(FieldTransformRuleSchema).default([]),
});

export type TemplateTransforms = z.infer<typeof TemplateTransformsSchema>;

