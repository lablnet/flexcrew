# Relational Indexing Strategies & ESR Rule Guide

## 1. The ESR (Equality, Sort, Range) Rule for Composite Indexes
When creating composite indexes for queries with multiple clauses, arrange index columns in this strict order:
1. **Equality (`=`) Columns First**: Columns filtered by exact match (`WHERE status = 'active' AND org_id = 12`).
2. **Sort (`ORDER BY`) Columns Second**: Columns governing ordering (`ORDER BY created_at DESC`).
3. **Range (`<`, `>`, `BETWEEN`) Columns Last**: Columns filtered by inequalities (`AND amount > 500`).

## 2. Index Archetypes
- **B-Tree**: Default general-purpose index for equality, ranges, prefix matching, and sorting.
- **GIN (Generalized Inverted Index)**: Essential for PostgreSQL `JSONB` containment queries (`@>`), full-text search vectors (`tsvector`), and array searches.
- **BRIN (Block Range Index)**: Extremely lightweight index for massive append-only timeseries tables physically sorted by timestamp.
- **Partial Indexes**: Index only a subset of rows to save memory:
  ```sql
  CREATE INDEX idx_active_subscriptions ON subscriptions(user_id) WHERE status = 'active';
  ```
