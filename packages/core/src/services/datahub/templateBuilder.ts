import type { BuilderField } from '../../types/datahubBuilder.js';
import type { PaginationConfig, StepWrightStep, TabTemplate } from '../../types/datahub.js';
import { validateBrowserUrl } from './nativeTemplateValidation.js';

/** Turn human labels into bounded, unambiguous dataset column names. */
export function builderFieldName(value: string): string {
  const name = value.trim().replace(/\s+/g, ' ');
  if (
    !name ||
    name.length > 80 ||
    ['__proto__', 'prototype', 'constructor'].includes(name.toLowerCase())
  )
    throw new Error(
      'Choose a field name between 1 and 80 characters, without reserved object names.'
    );
  return name;
}

/** Compile observed selectors into a replayable StepWright workflow without guessing row alignment. */
export function buildSelectedTemplate(
  sourceUrl: string,
  allFields: BuilderField[],
  scope: 'single' | 'repeated',
  setup: StepWrightStep[] = [],
  pagination?: PaginationConfig
): TabTemplate[] {
  validateBrowserUrl(sourceUrl);
  if (pagination) {
    if (pagination.strategy === 'next' && !pagination.nextButton?.object?.trim())
      throw new Error('Next-page pagination requires a button selector.');
    if (
      pagination.maxPages !== undefined &&
      (!Number.isInteger(pagination.maxPages) || pagination.maxPages < 1 || pagination.maxPages > 100)
    )
      throw new Error('maxPages must be between 1 and 100.');
  }
  const fields = allFields.filter((field) => !field.parentId);
  if (!fields.length || allFields.length > 30) throw new Error('Select between 1 and 30 fields.');
  const allNames = allFields.map((field) => builderFieldName(field.name));
  const names = fields.map((field) => builderFieldName(field.name));
  if (new Set(allNames.map((name) => name.toLowerCase())).size !== allNames.length)
    throw new Error('Field names must be unique.');
  const initSteps: StepWrightStep[] = setup.some((step) => step.action === 'navigate')
    ? structuredClone(setup)
    : [{ id: 'builder-source', action: 'navigate', value: sourceUrl }, ...structuredClone(setup)];
  let perPageSteps: StepWrightStep[];
  if (scope === 'repeated') {
    const group = fields[0].group;
    if (
      !group ||
      fields.some(
        (field) => field.group?.selector !== group.selector || field.group?.xpath !== group.xpath
      )
    )
      throw new Error(
        'Select fields from the same repeated record group, or choose a single record.'
      );
    perPageSteps = [
      {
        id: 'builder-records',
        action: 'foreach',
        object_type: 'css',
        object: group.selector,
        subSteps: fields.map((field, index) => ({
          id: `builder-field-${index + 1}`,
          action: 'data',
          object_type: 'xpath',
          object: `(${group.xpath})[{{i_plus1}}]${field.group!.relativeXPath}`,
          key: names[index],
          data_type: field.dataType,
          timeout: 0,
        })),
      },
    ];
  } else {
    perPageSteps = fields.map((field, index) => ({
      id: `builder-field-${index + 1}`,
      action: 'data',
      object_type: 'css',
      object: field.selector,
      key: names[index],
      data_type: field.dataType,
      timeout: 0,
    }));
  }
  const children = allFields.filter((field) => field.parentId);
  const parents = new Set(children.map((field) => field.parentId));
  if (parents.size > 1) throw new Error('Choose one link column for detail extraction.');
  if (children.length) {
    const parent = fields.find((field) => field.id === children[0].parentId);
    if (!parent || parent.dataType !== 'href')
      throw new Error('Detail fields require a link URL column on the source page.');
    perPageSteps.push({
      id: 'builder-details',
      action: 'follow',
      key: builderFieldName(parent.name),
      subSteps: children.map((field, index) => ({
        id: `builder-detail-${index + 1}`,
        action: 'data',
        object_type: 'css',
        object: field.selector,
        key: builderFieldName(field.name),
        data_type: field.dataType,
        timeout: 3000,
      })),
    });
  }
  return [
    {
      tab: 'selected-records',
      initSteps,
      perPageSteps,
      pagination: pagination ?? { strategy: 'none', maxPages: 1 },
    },
  ];
}
