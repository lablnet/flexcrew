# Dual-Write & Shadowing Protocol

1. Expand: Support new and old schemas.
2. Dual-write to both.
3. Backfill historic data.
4. Flip read path.
5. Contract: Deprecate old schema.

## Dual-Write Implementation Safeguards
- Always execute dual writes inside a single database transaction or asynchronous event stream.
- Log write discrepancies immediately with metric counters.
- Ensure backfill scripts operate in idempotent batches with checkpoints.
