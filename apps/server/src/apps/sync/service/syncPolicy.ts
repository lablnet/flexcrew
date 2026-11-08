/** Pure rules shared by the sync endpoints (kept free of I/O so they are unit-testable). */

export const LEASE_MS = 5 * 60_000;
export const MAX_BATCH = 100;

export interface Lease { owner: string | null; until: Date | null }

/** Who may hold the write lease right now. `takeOver` is the user's explicit choice on the other device. */
export function leaseDecision(lease: Lease, device: string, now: Date, takeOver: boolean): 'grant' | 'held' {
  if (!lease.owner || !lease.until || lease.until <= now) return 'grant';
  if (lease.owner === device) return 'grant';
  return takeOver ? 'grant' : 'held';
}

export function leaseHeldBy(lease: Lease, device: string, now: Date): boolean {
  return lease.owner === device && !!lease.until && lease.until > now;
}

/** A client timestamp is only a display hint: it is never allowed to lie about the future. */
export function clampCreatedAt(value: string | undefined, now: Date): Date {
  const parsed = value ? new Date(value) : now;
  return Number.isNaN(parsed.getTime()) || parsed > now ? now : parsed;
}

/** The batch must continue exactly from the server's tail, otherwise the client resends from the tail. */
export function continuesFrom(afterClientId: string | null, tailClientId: string | null): boolean {
  return (afterClientId ?? null) === (tailClientId ?? null);
}
