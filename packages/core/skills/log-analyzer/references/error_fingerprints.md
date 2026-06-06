# Distributed Server Error Fingerprints & Incident Catalog

Catalog of high-frequency production error signatures and their verified diagnostic procedures.

---

## 1. Database & Persistence Errors
- **`deadlock detected` (PostgreSQL)**:
  - *Cause*: Two concurrent transactions acquiring row locks in differing sequence ($A 	o B$ vs $B 	o A$).
  - *Fix*: Enforce deterministic row locking ordering (e.g. `ORDER BY id`) in all batch operations.
- **`remaining connection slots are reserved for non-replication superuser connections`**:
  - *Cause*: Connection pool exhaustion due to missing pool limits or leaked unclosed connections.
  - *Fix*: Deploy PgBouncer connection pooling; verify all async queries release connections back to the pool in `finally` blocks.

## 2. Node.js & Runtime Exceptions
- **`JavaScript heap out of memory` (Exit code 137)**:
  - *Cause*: Memory leak caused by un-cleared event listeners, global cache maps without eviction policies, or buffering massive files into memory.
  - *Fix*: Stream large files using Node.js readable/writable streams; enforce LRU cache ceilings.
- **`UnhandledPromiseRejection`**:
  - *Cause*: An asynchronous promise threw an exception without an attached `.catch()` or `try/catch` block.
  - *Fix*: Wrap all async controller functions in standardized async error handling middleware.
