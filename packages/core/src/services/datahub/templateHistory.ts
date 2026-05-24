import { createHash, randomUUID } from 'node:crypto';
import type { ExtractionTemplate, TemplateVersion, TemplateReview } from '../../types/datahub.js';
import type { DataHubDatabase } from './database.js';
import { TableRepository } from '../../db/orm.js';

type VersionRow = {
  id: string;
  template_id: string;
  version: number;
  snapshot_json: string;
  created_at: string;
  reason: string;
};

type ReviewRow = {
  id: string;
  template_id: string;
  base_revision: string;
  candidate_json: string;
  records_json: string;
  row_count: number;
  created_at: string;
  status: string;
  resolved_at: string | null;
};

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
  private readonly versionsRepo: TableRepository<VersionRow>;
  private readonly reviewsRepo: TableRepository<ReviewRow>;

  /** Use the owning catalog connection so history writes share its transactions. */
  constructor(private readonly db: DataHubDatabase) {
    this.versionsRepo = new TableRepository<VersionRow>(this.db as any, 'datahub_template_versions');
    this.reviewsRepo = new TableRepository<ReviewRow>(this.db as any, 'datahub_template_reviews');
  }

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
    this.versionsRepo.insert({
      id: version.id,
      template_id: template.id,
      version: version.version,
      snapshot_json: JSON.stringify(template),
      created_at: version.createdAt,
      reason,
    });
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
    const row = this.versionsRepo.findOne({ template_id: templateId });
    if (!row) return null;
    const latestRow = this.versionsRepo.find({
      where: { template_id: templateId },
      orderBy: 'version DESC',
      limit: 1,
    })[0];
    return latestRow ? this.decodeVersion(latestRow) : null;
  }

  /** Return immutable definitions newest first for the version selector. */
  versions(templateId: string): TemplateVersion[] {
    return this.versionsRepo
      .find({
        where: { template_id: templateId },
        orderBy: 'version DESC',
      })
      .map((row) => this.decodeVersion(row));
  }

  /** Count pending reviews without loading their record previews into every catalog refresh. */
  pendingCount(templateId: string): number {
    return this.reviewsRepo.count({
      template_id: templateId,
      status: 'pending',
    });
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
    return this.reviewsRepo
      .find({
        where: { template_id: templateId },
        orderBy: 'created_at DESC, rowid DESC',
      })
      .map((row) => this.decode(row));
  }

  /** Read the exact verified candidate associated with a user's approval action. */
  getReview(id: string): TemplateReview | null {
    const row = this.reviewsRepo.findById(id);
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
      this.reviewsRepo.update(
        { id: existing.id, status: 'pending' },
        {
          records_json: JSON.stringify(refreshed.records),
          row_count: refreshed.rowCount,
          created_at: refreshed.createdAt,
        }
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
    this.reviewsRepo.insert({
      id: review.id,
      template_id: review.templateId,
      base_revision: baseRevision,
      candidate_json: JSON.stringify(candidate),
      records_json: JSON.stringify(review.records),
      row_count: review.rowCount,
      created_at: review.createdAt,
      status: review.status,
    });
    return review;
  }

  /** Resolve a proposal within the same transaction as approval or rejection. */
  resolve(id: string, status: 'approved' | 'rejected'): void {
    this.reviewsRepo.update(
      { id, status: 'pending' },
      {
        status,
        resolved_at: new Date().toISOString(),
      }
    );
  }

  /** Remove only the history belonging to an explicitly deleted template. */
  delete(templateId: string): void {
    this.reviewsRepo.delete({ template_id: templateId });
    this.versionsRepo.delete({ template_id: templateId });
  }
}
