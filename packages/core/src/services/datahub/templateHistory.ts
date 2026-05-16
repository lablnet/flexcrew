import { createHash, randomUUID } from 'node:crypto';
import type { ExtractionTemplate, TemplateVersion, TemplateReview } from '../../types/datahub.js';
import type { DataHubDatabase } from './database.js';

/** Hash the reviewed definition independently of timestamps so concurrent repairs cannot overwrite each other. */
export function templateRevision(template: ExtractionTemplate): string {
  const definition = {
    id: template.id,
    name: template.name,
    description: template.description ?? null,
    sourceUrl: template.sourceUrl,
    templates: template.templates,
    schema: template.schema,
    ...(template.qualityRules ? { qualityRules: template.qualityRules } : {}),
    ...(template.transforms ? { transforms: template.transforms } : {}),
  };
  return createHash('sha256').update(JSON.stringify(definition)).digest('hex');
}

/** Own immutable template snapshots and proposed repairs; the active catalog is changed separately. */
export class TemplateHistoryStore {
  /** Use the owning catalog connection so history writes share its transactions. */
  constructor(private readonly db: DataHubDatabase) {}

  /** Preserve a definition exactly once per revision, including legacy catalog baselines. */
  record(template: ExtractionTemplate, reason = 'Saved template'): TemplateVersion {
    const latest = this.latest(template.id);
    if (latest && templateRevision(latest.template) === templateRevision(template)) return latest;
    const version: TemplateVersion = {
      id: `ver-${randomUUID()}`,
      templateId: template.id,
      version: (latest?.version ?? 0) + 1,
      template,
      createdAt: template.updatedAt,
      reason,
    };
    this.db
      .prepare(
        'INSERT INTO datahub_template_versions (id, template_id, version, snapshot_json, created_at, reason) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(
        version.id,
        template.id,
        version.version,
        JSON.stringify(template),
        version.createdAt,
        reason
      );
    return version;
  }

  /** Decode an immutable version while preserving its exact JSON definition. */
  private decodeVersion(row: any): TemplateVersion {
    return {
      id: row.id,
      templateId: row.template_id,
      version: row.version,
      template: JSON.parse(row.snapshot_json),
      createdAt: row.created_at,
      reason: row.reason,
    };
  }

  /** Read only the latest version for provenance and duplicate-snapshot checks. */
  latest(templateId: string): TemplateVersion | null {
    const row = this.db
      .prepare(
        'SELECT * FROM datahub_template_versions WHERE template_id = ? ORDER BY version DESC LIMIT 1'
      )
      .get(templateId);
    return row ? this.decodeVersion(row) : null;
  }

  /** Return immutable definitions newest first for the version selector. */
  versions(templateId: string): TemplateVersion[] {
    return this.db
      .prepare(
        'SELECT * FROM datahub_template_versions WHERE template_id = ? ORDER BY version DESC'
      )
      .all(templateId)
      .map((row) => this.decodeVersion(row));
  }

  /** Count pending reviews without loading their record previews into every catalog refresh. */
  pendingCount(templateId: string): number {
    return Number(
      this.db
        .prepare(
          "SELECT COUNT(*) AS count FROM datahub_template_reviews WHERE template_id = ? AND status = 'pending'"
        )
        .get(templateId).count
    );
  }

  /** Decode one stored proposal without interpreting any page-provided content. */
  private decode(row: any): TemplateReview {
    return {
      id: row.id,
      templateId: row.template_id,
      baseRevision: row.base_revision,
      candidate: JSON.parse(row.candidate_json),
      records: JSON.parse(row.records_json),
      rowCount: row.row_count,
      createdAt: row.created_at,
      status: row.status,
      resolvedAt: row.resolved_at ?? undefined,
    };
  }

  /** Read proposals newest first; a proposal never changes the active template. */
  reviews(templateId: string): TemplateReview[] {
    return this.db
      .prepare(
        'SELECT * FROM datahub_template_reviews WHERE template_id = ? ORDER BY created_at DESC, rowid DESC'
      )
      .all(templateId)
      .map((row) => this.decode(row));
  }

  /** Read the exact verified candidate associated with a user's approval action. */
  getReview(id: string): TemplateReview | null {
    const row = this.db.prepare('SELECT * FROM datahub_template_reviews WHERE id = ?').get(id);
    return row ? this.decode(row) : null;
  }

  /** Persist a bounded record preview and reuse identical pending repairs against the same baseline. */
  propose(
    current: ExtractionTemplate,
    candidate: ExtractionTemplate,
    rows: Array<Record<string, unknown>>
  ): TemplateReview {
    const baseRevision = templateRevision(current);
    const existing = this.reviews(current.id).find(
      (review) =>
        review.status === 'pending' &&
        review.baseRevision === baseRevision &&
        templateRevision(review.candidate) === templateRevision(candidate)
    );
    if (existing) {
      const refreshed = {
        ...existing,
        records: rows.slice(0, 20),
        rowCount: rows.length,
        createdAt: new Date().toISOString(),
      };
      this.db
        .prepare(
          'UPDATE datahub_template_reviews SET records_json = ?, row_count = ?, created_at = ? WHERE id = ? AND status = ?'
        )
        .run(
          JSON.stringify(refreshed.records),
          refreshed.rowCount,
          refreshed.createdAt,
          existing.id,
          'pending'
        );
      return refreshed;
    }
    const review: TemplateReview = {
      id: `review-${randomUUID()}`,
      templateId: current.id,
      baseRevision,
      candidate,
      records: rows.slice(0, 20),
      rowCount: rows.length,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        'INSERT INTO datahub_template_reviews (id, template_id, base_revision, candidate_json, records_json, row_count, created_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        review.id,
        review.templateId,
        baseRevision,
        JSON.stringify(candidate),
        JSON.stringify(review.records),
        review.rowCount,
        review.createdAt,
        review.status
      );
    return review;
  }

  /** Resolve a proposal within the same transaction as approval or rejection. */
  resolve(id: string, status: 'approved' | 'rejected'): void {
    this.db
      .prepare(
        'UPDATE datahub_template_reviews SET status = ?, resolved_at = ? WHERE id = ? AND status = ?'
      )
      .run(status, new Date().toISOString(), id, 'pending');
  }

  /** Remove only the history belonging to an explicitly deleted template. */
  delete(templateId: string): void {
    this.db.prepare('DELETE FROM datahub_template_reviews WHERE template_id = ?').run(templateId);
    this.db.prepare('DELETE FROM datahub_template_versions WHERE template_id = ?').run(templateId);
  }
}
