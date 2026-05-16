import type { TabTemplate } from '../../types/datahub.js';

/** Reusable flows must load their source rather than relying on the last open page. */
export function withSourceNavigation(templates: TabTemplate[], url: string): TabTemplate[] {
  return templates.map((template) => {
    const init = template.initSteps ?? [];
    if (init.some((step) => step.action === 'navigate')) return template;
    return {
      ...template,
      initSteps: [{ id: 'datahub-source', action: 'navigate', value: url }, ...init],
    };
  });
}
