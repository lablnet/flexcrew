import type { ExtractionTemplate } from '../../types/datahub.js';

/** Compare executable workflow content independently of generated IDs and labels. */
export function templateFingerprint(template: ExtractionTemplate): string {
  /** Normalize object key order and ignore generated IDs when comparing workflow content. */
  const canonical = (value: any): any =>
    Array.isArray(value)
      ? value.map(canonical)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.keys(value)
              .filter((key) => key !== 'id')
              .sort()
              .map((key) => [key, canonical(value[key])])
          )
        : value;
  return JSON.stringify([
    new URL(template.sourceUrl).href,
    canonical(template.templates),
    ...(template.qualityRules ? [canonical(template.qualityRules)] : []),
    ...(template.transforms ? [canonical(template.transforms)] : []),
  ]);
}
