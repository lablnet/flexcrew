---
name: db-schema-designer
description: Relational (PostgreSQL, MySQL, SQLite) and document database schema architecture, normalization (3NF), primary key selection (UUIDv7 vs BigInt), index strategies, and partitioning. Use when designing new database schemas, adding tables, optimizing query performance, or creating migration scripts.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Database Schema Architecture & Index Optimization Skill

Guides the creation of robust, scalable database schemas adhering to strict relational modeling and performance best practices.

---

## 1. Relational Design Rules

1. **Primary Key Selection**:
   - Prefer **UUIDv7** (time-ordered, collision-free, distributed-safe) or BigInt auto-increment.
   - Never use random UUIDv4 as primary keys in high-insert tables: random keys fragment B-tree indexes and degrade disk I/O.
2. **Foreign Keys & Integrity**:
   - Always define explicit foreign key constraints with appropriate deletion semantics (`ON DELETE CASCADE` for owned children; `ON DELETE RESTRICT` for financial/critical entities).
   - Never allow soft-deleted records to orphan child records silently.
3. **Audit Columns**:
   - Every table must have `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` and `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
4. **Indexing Strategy**:
   - Every foreign key column must have an index (Postgres does not auto-index foreign keys).
   - Compound indexes: place equality columns first, range/sort columns last (ESR rule: Equality, Sort, Range).
   - Use partial indexes for soft-deleted tables: `CREATE INDEX idx_users_email ON users(email) WHERE deleted_at IS NULL;`.

---

## 2. Package Structure
- `tasks/schema_normalization.md`: Step-by-step normal form (1NF through 3NF) guide.
- `references/index_optimization.md`: Index selection cheat sheet (B-Tree, GIN, BRIN, Partial).
