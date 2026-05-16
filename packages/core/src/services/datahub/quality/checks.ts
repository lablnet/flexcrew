import { createHash } from 'node:crypto';
import {
  QualityRulesSchema,
  type QualityRules,
  type QualityReport,
  type QualityIssue,
} from '../../../types/datahubQuality.js';
import { canonicalRecordValue } from '../comparison/values.js';

/** Treat whitespace/null and empty containers as absent, while preserving legitimate numeric zero and false. */
function missing(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && !value.trim()) ||
    (Array.isArray(value) && !value.length) ||
    (typeof value === 'object' && !Array.isArray(value) && !Object.keys(value as object).length)
  );
}
/** Validate URL syntax only; never perform network requests or silently rewrite extracted cells. */
function validUrl(value: unknown, baseUrl: string, allowRelative: boolean): boolean {
  if (typeof value !== 'string' || /\s/.test(value.trim())) return false;
  try {
    const parsed = allowRelative ? new URL(value.trim(), baseUrl) : new URL(value.trim());
    return ['http:', 'https:'].includes(parsed.protocol) && !!parsed.hostname;
  } catch {
    return false;
  }
}
/** Evaluate every row, retaining exact counts and at most 100 issue examples without modifying records. */
export function checkFieldQuality(
  rows: Record<string, unknown>[],
  input: QualityRules,
  sourceUrl: string
): QualityReport {
  const rules = QualityRulesSchema.parse(input);
  const report: QualityReport = {
    status: 'passed',
    rowCount: rows.length,
    totalIssues: 0,
    counts: { missing_required: 0, duplicate_row: 0, invalid_url: 0, row_count: 0 },
    issues: [],
    truncated: false,
    rules,
    checkedAt: new Date().toISOString(),
  };
  if (!rules.enabled) return report;
  const add = (issue: QualityIssue) => {
    report.totalIssues++;
    report.counts[issue.code]++;
    if (report.issues.length < 100) report.issues.push(issue);
  };
  if (rules.minRows !== undefined && rows.length < rules.minRows)
    add({
      code: 'row_count',
      message: `Expected at least ${rules.minRows} rows; extracted ${rows.length}.`,
    });
  if (rules.maxRows !== undefined && rows.length > rules.maxRows)
    add({
      code: 'row_count',
      message: `Expected at most ${rules.maxRows} rows; extracted ${rows.length}.`,
    });
  const seen = new Map<string, number>();
  rows.forEach((record, index) => {
    const row = index + 1;
    for (const field of rules.requiredFields)
      if (!Object.hasOwn(record, field) || missing(record[field]))
        add({
          code: 'missing_required',
          row,
          field,
          message: `Row ${row}: required field “${field}” is missing or blank.`,
        });
    for (const field of rules.urlFields)
      if (
        Object.hasOwn(record, field) &&
        !missing(record[field]) &&
        !validUrl(record[field], sourceUrl, rules.allowRelativeUrls)
      )
        add({
          code: 'invalid_url',
          row,
          field,
          message: `Row ${row}: “${field}” must be ${rules.allowRelativeUrls ? 'an HTTP(S) URL or a valid relative link' : 'an absolute HTTP(S) URL'}.`,
        });
    if (rules.detectDuplicates) {
      const hash = createHash('sha256').update(canonicalRecordValue(record)).digest('hex');
      const original = seen.get(hash);
      if (original !== undefined)
        add({
          code: 'duplicate_row',
          row,
          duplicateOf: original,
          message: `Row ${row} duplicates row ${original}.`,
        });
      else seen.set(hash, row);
    }
  });
  report.truncated = report.totalIssues > report.issues.length;
  if (report.totalIssues) report.status = rules.onFailure === 'block' ? 'failed' : 'warning';
  return report;
}
/** Produce a compact status suitable for run summaries and scheduled-run error notifications. */
export function qualitySummary(report: QualityReport): string {
  return report.totalIssues
    ? `Quality ${report.status === 'failed' ? 'failed' : 'warning'}: ${report.counts.missing_required} missing required, ${report.counts.duplicate_row} duplicate rows, ${report.counts.invalid_url} invalid URLs, ${report.counts.row_count} row-count violations.`
    : `Quality passed: ${report.rowCount} rows checked.`;
}
/** Carry structured validation evidence through tool errors without claiming invalid rows were saved. */
export class FieldQualityError extends Error {
  constructor(readonly report: QualityReport) {
    super(
      qualitySummary(report) +
        ' ' +
        report.issues
          .slice(0, 3)
          .map((issue) => issue.message)
          .join(' ')
    );
    this.name = 'FieldQualityError';
  }
}
/** Reject only blocking policies; warning policies preserve every extracted row. */
export function assertFieldQuality(report: QualityReport | undefined): void {
  if (report?.status === 'failed') throw new FieldQualityError(report);
}
