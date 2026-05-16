import { DatasetDiffResult, DatasetItem } from '../../types/datahub.js';

/**
 * Key-based Diff Engine for DataHub datasets.
 *
 * Compares Run N vs Run N-1 to identify added items, removed items,
 * and field-level changes (e.g. price drops, stock updates).
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class DatasetDiffEngine {
  /**
   * Determine the best primary key candidate in a dataset (id, url, sku, title, name, or first column).
   */
  static findKeyField(sampleItem: Record<string, unknown>): string {
    const candidates = [
      'id',
      'url',
      'href',
      'link',
      'sku',
      'product_id',
      'title',
      'name',
      'company',
    ];
    for (const key of candidates) {
      if (key in sampleItem && sampleItem[key]) {
        return key;
      }
    }
    const keys = Object.keys(sampleItem);
    return keys[0] || 'id';
  }

  /**
   * Compare two sets of items and calculate deltas and summary insights.
   */
  static compareRuns(
    datasetId: string,
    runAId: string,
    itemsA: DatasetItem[],
    runBId: string,
    itemsB: DatasetItem[],
    explicitKeyField?: string
  ): DatasetDiffResult {
    const keyField =
      explicitKeyField || (itemsA[0]?.data ? this.findKeyField(itemsA[0].data) : 'id');

    const mapA = new Map<string, Record<string, unknown>>();
    const mapB = new Map<string, Record<string, unknown>>();

    for (const it of itemsA) {
      const keyVal = String(it.data[keyField] ?? JSON.stringify(it.data));
      mapA.set(keyVal, it.data);
    }

    for (const it of itemsB) {
      const keyVal = String(it.data[keyField] ?? JSON.stringify(it.data));
      mapB.set(keyVal, it.data);
    }

    const added: Array<Record<string, unknown>> = [];
    const removed: Array<Record<string, unknown>> = [];
    const modified: DatasetDiffResult['modified'] = [];
    const summary: string[] = [];

    // Find added & modified (present in B)
    for (const [key, dataB] of mapB.entries()) {
      if (!mapA.has(key)) {
        added.push(dataB);
      } else {
        const dataA = mapA.get(key)!;
        const changes: Record<string, { from: unknown; to: unknown }> = {};
        let hasChanges = false;

        const allKeys = new Set([...Object.keys(dataA), ...Object.keys(dataB)]);
        for (const col of allKeys) {
          if (dataA[col] !== dataB[col]) {
            changes[col] = { from: dataA[col], to: dataB[col] };
            hasChanges = true;
          }
        }

        if (hasChanges) {
          modified.push({
            key,
            before: dataA,
            after: dataB,
            changes,
          });
        }
      }
    }

    // Find removed (present in A but not B)
    for (const [key, dataA] of mapA.entries()) {
      if (!mapB.has(key)) {
        removed.push(dataA);
      }
    }

    // Build human-readable bulleted insights
    if (added.length > 0) {
      summary.push(`+ ${added.length} new items added.`);
    }
    if (removed.length > 0) {
      summary.push(`- ${removed.length} items removed.`);
    }
    if (modified.length > 0) {
      summary.push(`~ ${modified.length} items updated.`);
      // Extract top notable field changes (e.g. price drops)
      for (const mod of modified.slice(0, 3)) {
        for (const [col, delta] of Object.entries(mod.changes)) {
          if (typeof delta.from === 'number' && typeof delta.to === 'number') {
            const diffPct = (((delta.to - delta.from) / delta.from) * 100).toFixed(1);
            summary.push(
              `• ${mod.key}: ${col} changed from ${delta.from} to ${delta.to} (${diffPct}%)`
            );
          }
        }
      }
    }

    if (summary.length === 0) {
      summary.push('No differences detected between runs.');
    }

    return {
      datasetId,
      runA: runAId,
      runB: runBId,
      addedCount: added.length,
      removedCount: removed.length,
      modifiedCount: modified.length,
      added,
      removed,
      modified,
      summary,
    };
  }
}
