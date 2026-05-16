import type { ExtractionTemplate, Dataset } from '../../types/datahub.js';

/** Map the repository's fixed SQLite column projection to the public template entity. */
export function mapTemplateRow(row: Record<string, any>): ExtractionTemplate {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    sourceUrl: row.source_url,
    templates: JSON.parse(row.templates_json),
    ...(row.quality_json ? { qualityRules: JSON.parse(row.quality_json) } : {}),
    ...(row.transforms_json ? { transforms: JSON.parse(row.transforms_json) } : {}),
    schema: JSON.parse(row.schema_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Map the repository's fixed SQLite column projection to the public dataset entity. */
export function mapDatasetRow(row: Record<string, any>): Dataset {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    templateId: row.template_id,
    sourceUrl: row.source_url,
    schema: JSON.parse(row.schema_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
