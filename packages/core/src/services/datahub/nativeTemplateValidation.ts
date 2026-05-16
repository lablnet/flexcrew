import type { StepWrightStep, TabTemplate } from '../../types/datahub.js';

/** Accept only network URLs without credentials before passing navigation to a browser. */
export function validateBrowserUrl(url: string): string {
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password)
    throw new Error('Browser navigation requires an HTTP(S) URL without embedded credentials.');
  return parsed.href;
}

/** Reject unbounded waits, scroll distances, and invalid numeric values. */
export function assertBoundedValue(value: number | undefined, limit = 10000): void {
  if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > limit))
    throw new Error(`Value must be between 0 and ${limit}.`);
}

/** Validate the complete workflow before any browser side effects can occur. */
export function validateNativeTemplates(templates: TabTemplate[]): void {
  const supported = new Set([
    'navigate',
    'click',
    'input',
    'data',
    'scroll',
    'wait',
    'foreach',
    'follow',
  ]);
  let stepCount = 0;
  /** Recursively validate supported actions and nesting before any step is executed. */
  const validate = (list: StepWrightStep[], depth = 0) => {
    if (depth > 5) throw new Error('Template nesting exceeds 5 levels.');
    for (const [index, step] of list.entries()) {
      if (++stepCount > 500) throw new Error('Template exceeds 500 steps.');
      if (!supported.has(step.action))
        throw new Error(`Unsupported native StepWright action: ${step.action}`);
      if (
        step.action === 'follow' &&
        (!step.key || !step.subSteps?.length || index !== list.length - 1)
      )
        throw new Error(
          'follow requires a link column key, subSteps, and must be the final step in its scope.'
        );
      if (step.action === 'navigate') validateBrowserUrl(step.value || '');
      if (['click', 'input', 'data', 'foreach'].includes(step.action) && !step.object)
        throw new Error(`Missing selector for ${step.id}`);
      if (step.action === 'data' && !step.key) throw new Error(`Missing data key for ${step.id}`);
      assertBoundedValue(step.wait);
      assertBoundedValue(step.timeout);
      if (step.action === 'wait') assertBoundedValue(step.wait ?? Number(step.value || 500));
      if (step.action === 'foreach' && !step.subSteps?.length)
        throw new Error('foreach requires subSteps.');
      if (step.index_key && !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(step.index_key))
        throw new Error('Invalid loop index key.');
      if (step.subSteps) validate(step.subSteps, depth + 1);
    }
  };
  // Validate the entire workflow before touching the page.
  for (const template of templates) {
    validate(template.initSteps);
    validate(template.perPageSteps.length ? template.perPageSteps : template.steps || []);
    const pagination = template.pagination;
    if (
      pagination &&
      (!Number.isInteger(pagination.maxPages) ||
        pagination.maxPages < 1 ||
        pagination.maxPages > 100)
    )
      throw new Error('maxPages must be between 1 and 100.');
    if (pagination?.strategy === 'next' && !pagination.nextButton?.object)
      throw new Error('Next pagination requires a button selector.');
    assertBoundedValue(pagination?.nextButton?.wait);
    assertBoundedValue(pagination?.scrollDelay);
    assertBoundedValue(pagination?.scroll?.delay);
    if (pagination?.scroll?.offset !== undefined)
      assertBoundedValue(Math.abs(pagination.scroll.offset));
  }
}
