/** Minimal SQL access the apps depend on (implemented by `lib/db`). */
export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<T[]>;
}

export interface Database extends Queryable {
  /** Runs `work` on one connection inside BEGIN/COMMIT; rolls back if it throws. */
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
  /** Resolves when the database answers (readiness probe). */
  ping(): Promise<void>;
  close(): Promise<void>;
}
