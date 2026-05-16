import { resolveBrowserLink } from './browserLinks.js';
import type { StepWrightStep, TabTemplate } from '../../types/datahub.js';
import type { TemplatePage } from './nativeTemplateExecutor.js';
import { validateBrowserUrl } from './nativeTemplateValidation.js';
import { assertExtractionRows } from './templateValidation.js';

/** Collect child column names so absent links retain explicit empty detail cells. */
function detailColumns(steps: StepWrightStep[]): string[] {
  return steps.flatMap((step) => [
    ...(step.action === 'data' && step.key ? [step.key] : []),
    ...detailColumns(step.subSteps ?? []),
  ]);
}

/** Snapshot URLs before leaving a list, then join each detail result to its original parent row. */
export async function extractLinkedRecords(
  step: StepWrightStep,
  rows: Array<Record<string, unknown>>,
  page: TemplatePage,
  extract: (steps: StepWrightStep[]) => Promise<Array<Record<string, unknown>>>
): Promise<Array<Record<string, unknown>>> {
  if (!rows.length) return [];
  if (!rows.some((row) => Object.hasOwn(row, step.key!)))
    throw new Error('The linked column was not extracted: ' + step.key);
  if (!page.currentUrl)
    throw new Error('Linked extraction requires the DataHub native browser adapter.');
  const source = validateBrowserUrl(page.currentUrl());
  const base = page.baseUrl ? await page.baseUrl() : source;
  // Resolve against the actual document URL (including redirects), never the previously visited detail page.
  const targets = rows.map((row) => {
    const value = row[step.key!];
    if (value === null || value === undefined || value === '') return null;
    if (typeof value !== 'string' || !value.trim())
      throw new Error('The linked column must contain HTTP(S) URLs.');
    return resolveBrowserLink(value, base);
  });
  if (targets.filter(Boolean).length > 100)
    throw new Error('Linked extraction is limited to 100 pages per step.');
  const empty = Object.fromEntries(detailColumns(step.subSteps!).map((key) => [key, null]));
  const output: Array<Record<string, unknown>> = [];
  for (const [index, row] of rows.entries()) {
    page.check();
    const url = targets[index];
    if (!url) {
      output.push({ ...row, ...empty });
      continue;
    }
    page.progress?.(`Opening linked page ${index + 1} of ${rows.length}`, {
      rowCount: output.length,
    });
    await page.navigate(url);
    const details = await extract(step.subSteps!);
    try {
      assertExtractionRows(details);
    } catch {
      throw new Error(
        `Linked page returned no usable detail records: ${url}. Inspect it and repair the detail fields.`
      );
    }
    for (const detail of details) output.push({ ...row, ...empty, ...detail });
    if (output.length > 10000) throw new Error('Linked extraction exceeds 10000 rows.');
    page.check();
  }
  // Restore only after success. On failure/cancellation leave the relevant page available for inspection.
  if (targets.some(Boolean)) await page.navigate(source);
  return output;
}

/** Identify native-only workflow extensions before selecting an external runtime. */
export function requiresNativeLinks(templates: TabTemplate[]): boolean {
  const contains = (steps: StepWrightStep[]): boolean =>
    steps.some((step) => step.action === 'follow' || contains(step.subSteps ?? []));
  return templates.some((template) =>
    contains([...template.initSteps, ...template.perPageSteps, ...(template.steps ?? [])])
  );
}
