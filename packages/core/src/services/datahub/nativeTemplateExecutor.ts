import { extractLinkedRecords } from './nativeLinkExtraction.js';
import { validateNativeTemplates, assertBoundedValue } from './nativeTemplateValidation.js';
export { validateBrowserUrl } from './nativeTemplateValidation.js';
import type { StepWrightStep, TabTemplate } from '../../types/datahub.js';

export interface PageLocator {
  type: string;
  value: string;
}
export interface TemplatePage {
  check(): void;
  currentUrl?(): string;
  baseUrl?(): Promise<string>;
  progress?(message: string, details?: { step?: number; page?: number; rowCount?: number }): void;
  ready?(locator: PageLocator, timeoutMs?: number): Promise<void>;
  navigate(url: string): Promise<void>;
  click(locator: PageLocator): Promise<void>;
  fill(locator: PageLocator, value: string): Promise<void>;
  extract(
    locator: PageLocator,
    type: string,
    attribute?: string,
    timeoutMs?: number
  ): Promise<unknown[]>;
  exists(locator: PageLocator): Promise<boolean>;
  scroll(pixels: number): Promise<void>;
  wait(milliseconds: number): Promise<void>;
}

/** Native adapter for the supported declarative StepWright subset; no Playwright runtime. */
export async function executeNativeTemplates(
  templates: TabTemplate[],
  page: TemplatePage
): Promise<Array<Record<string, unknown>>> {
  // Validate the template
  validateNativeTemplates(templates);

  let executed = 0;
  /** Substitute declared loop indices while leaving unknown placeholders untouched. */
  const substitute = (value: string | undefined, vars: Record<string, number>) =>
    (value || '').replace(/\{\{(\w+)\}\}/g, (match, key) =>
      key in vars ? String(vars[key]) : match
    );
  /** Resolve one declarative selector using the current nested-loop variables. */
  const loc = (
    step: { object_type?: string; object?: string },
    vars: Record<string, number> = {}
  ): PageLocator => ({ type: step.object_type || 'css', value: substitute(step.object, vars) });
  /** Combine observed columns with any row-local foreach results before following links. */
  function combineRows(columns: Map<string, unknown[]>, nested: Array<Record<string, unknown>>) {
    const length = columns.size
      ? Math.max(...[...columns.values()].map((values) => values.length))
      : 0;
    if ([...columns.values()].some((values) => values.length !== length && values.length !== 1))
      throw new Error(
        'Extraction fields have different row counts. Use foreach with indexed selectors for sparse records.'
      );
    const rows = Array.from({ length }, (_, index) =>
      Object.fromEntries(
        [...columns].map(([key, values]) => [key, values[values.length === 1 ? 0 : index]])
      )
    );
    if (nested.length) return nested.map((row) => ({ ...rows[0], ...row }));
    return rows;
  }
  /** Interpret bounded steps and combine extracted columns into indexed records for this scope. */
  async function steps(
    list: StepWrightStep[],
    vars: Record<string, number> = {},
    inLoop = false
  ): Promise<Array<Record<string, unknown>>> {
    const columns = new Map<string, unknown[]>();
    const nested: Array<Record<string, unknown>> = [];
    for (const step of list) {
      page.check();
      page.progress?.(`${step.action}: ${step.key || step.object || step.id}`.slice(0, 160), {
        step: executed + 1,
      });
      if (++executed > 5000) throw new Error('Execution exceeds 5000 actions.');
      switch (step.action) {
        case 'navigate':
          await page.navigate(substitute(step.value, vars));
          break;
        case 'click':
          await page.ready?.(loc(step, vars), step.timeout);
          await page.click(loc(step, vars));
          break;
        case 'input':
          await page.ready?.(loc(step, vars), step.timeout);
          await page.fill(loc(step, vars), substitute(step.value, vars));
          break;
        case 'data': {
          const values = await page.extract(
            loc(step, vars),
            step.data_type || 'text',
            step.attribute_name,
            step.timeout
          );
          // Within foreach, StepWright data steps select one value for each explicit index.
          columns.set(step.key!, inLoop ? [values[0] ?? null] : values);
          break;
        }
        case 'scroll': {
          const pixels = Number(substitute(step.value, vars) || 700);
          assertBoundedValue(Math.abs(pixels));
          await page.scroll(pixels);
          break;
        }
        case 'wait':
          await page.wait(step.wait ?? Number(step.value || 500));
          break;
        case 'follow': {
          const rows = await extractLinkedRecords(
            step,
            combineRows(columns, nested),
            page,
            (child) => steps(child, vars, true)
          );
          if (step.wait) await page.wait(step.wait);
          page.check();
          return rows;
        }
        case 'foreach': {
          const count = (await page.extract(loc(step, vars), 'text')).length;
          if (count > 1000) throw new Error('foreach exceeds 1000 iterations.');
          const key = step.index_key || 'i';
          const rows: Array<Record<string, unknown>> = [];
          for (let i = 0; i < count; i++)
            rows.push(
              ...(await steps(step.subSteps!, { ...vars, [key]: i, [`${key}_plus1`]: i + 1 }, true))
            );
          if (step.key) columns.set(step.key, [rows]);
          else nested.push(...rows);
          break;
        }
      }
      if (step.action !== 'wait' && step.wait) await page.wait(step.wait);
      page.check();
    }
    return combineRows(columns, nested);
  }

  const output: Array<Record<string, unknown>> = [];
  for (const template of templates) {
    output.push(...(await steps(template.initSteps)));
    const pagination = template.pagination;
    const maxPages =
      pagination?.strategy && pagination.strategy !== 'none' ? pagination.maxPages : 1;
    for (let index = 0; index < maxPages; index++) {
      page.check();
      page.progress?.(`Extracting ${template.tab}, page ${index + 1}`, {
        page: index + 1,
        rowCount: output.length,
      });
      const pageRows = await steps(
        template.perPageSteps.length ? template.perPageSteps : template.steps || []
      );
      if (index > 0 && pageRows.length === 0) break;
      output.push(...pageRows);
      page.progress?.(`Extracted ${output.length} rows so far`, { rowCount: output.length });
      if (output.length > 10000) throw new Error('Extraction exceeds 10000 rows.');
      if (index + 1 >= maxPages) break;
      if (pagination?.strategy === 'next') {
        const next = loc(pagination.nextButton!);
        if (!(await page.exists(next))) break;
        await page.click(next);
        await page.wait(pagination.nextButton?.wait ?? 500);
      } else if (pagination?.strategy === 'scroll') {
        await page.scroll(pagination.scroll?.offset ?? 700);
        await page.wait(pagination.scroll?.delay ?? pagination.scrollDelay ?? 500);
      }
    }
  }
  return output;
}
