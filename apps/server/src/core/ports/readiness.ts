/**
 * A dependency the server needs before it can serve traffic (database, object storage, ...).
 * Adapters in `lib/` implement it; the container registers them; the health app runs them.
 */
export interface ReadinessCheck {
  /** Stable name shown in `/health/ready` (e.g. `postgres`). */
  readonly name: string;
  /** Resolves when healthy; rejects (or throws) when not. */
  check(): Promise<void>;
}
