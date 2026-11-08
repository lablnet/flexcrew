import { z } from 'zod';
import { parseHtml, parseSelector, selectAll, textContent } from './htmlQuery.js';

export const MAX_ROWS = 1000;
export const MAX_PAGE_BYTES = 2_000_000;
export const KEPT_RUNS_PER_TEMPLATE = 30;

const selector = z.string().trim().min(1).max(300).refine((s) => parseSelector(s) !== null, 'Use simple selectors: tag, .class, #id, [attr], [attr=value], space and >');
export const fieldSchema = z.object({
  name: z.string().trim().min(1).max(80),
  selector,
  /** Read this attribute instead of the text, e.g. `href`. */
  attr: z.string().trim().regex(/^[a-zA-Z][\w:-]{0,40}$/).optional(),
});
export const templateBody = z.object({
  name: z.string().trim().min(1).max(120),
  url: z.string().trim().url().max(2048).refine((u) => /^https?:\/\//i.test(u), 'Only http and https addresses'),
  rowSelector: selector,
  fields: z.array(fieldSchema).min(1).max(20).refine((f) => new Set(f.map((x) => x.name)).size === f.length, 'Field names must be different'),
  intervalHours: z.number().int().min(1).max(168).nullable().default(null),
});
export type TemplateInput = z.infer<typeof templateBody>;
export type TemplateField = z.infer<typeof fieldSchema>;

export interface Extracted { columns: string[]; rows: Array<Record<string, string>> }

/** Cuts the page into rows with `rowSelector`, then reads each field from inside its row. Rows with every field empty are dropped. */
export function extractRows(html: string, rowSelector: string, fields: readonly TemplateField[], base?: string): Extracted {
  const root = parseHtml(html);
  const rows: Array<Record<string, string>> = [];
  for (const rowNode of selectAll(root, rowSelector).slice(0, MAX_ROWS)) {
    const row: Record<string, string> = {};
    for (const field of fields) {
      const [node] = selectAll(rowNode, field.selector);
      let value = node ? (field.attr ? (node.attrs[field.attr.toLowerCase()] ?? '') : textContent(node)) : '';
      if (value && (field.attr === 'href' || field.attr === 'src') && base) { try { value = new URL(value, base).toString(); } catch { /* keep as written */ } }
      row[field.name] = value.slice(0, 2000);
    }
    if (Object.values(row).some((v) => v)) rows.push(row);
  }
  return { columns: fields.map((f) => f.name), rows };
}

/** True when a template with this interval is due at `now`. */
export const isDue = (nextRunAt: Date | string | null, now: Date): boolean => nextRunAt !== null && new Date(nextRunAt).getTime() <= now.getTime();
