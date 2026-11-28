import { describe, expect, it } from 'vitest';
import {
  DesktopLease,
  DesktopLeaseError,
  desktopBusyMessage,
  type LeaseGrant,
  type LeaseOwner,
} from '../../../src/services/desktopControl/desktopLease.js';

const chatA: LeaseOwner = { id: 'code-a', kind: 'chat' };
const chatB: LeaseOwner = { id: 'code-b', kind: 'chat' };
const pilot: LeaseOwner = { id: 'pilot-1', kind: 'pilot' };

function grantOf(lease: DesktopLease, owner: LeaseOwner): LeaseGrant {
  const answer = lease.acquire(owner);
  if (!answer.ok) throw new Error(answer.busy.message);
  return answer.grant;
}

describe('DesktopLease', () => {
  it('gives the free desktop to the first owner and tells the next one it is busy', () => {
    const lease = new DesktopLease(() => 1000);
    const a = grantOf(lease, chatA);
    expect(a.generation).toBe(1);
    expect(lease.acquire(chatB)).toEqual({
      ok: false,
      busy: { holderKind: 'chat', since: 1000, message: desktopBusyMessage('chat') },
    });
    expect(lease.acquire(pilot)).toMatchObject({ ok: false, busy: { message: 'The desktop is in use by another chat. Try again when it finishes, or stop it first.' } });
  });

  it('returns the same grant to the holder until it changes', () => {
    const lease = new DesktopLease();
    const first = grantOf(lease, chatA);
    const again = grantOf(lease, chatA);
    expect(again.generation).toBe(first.generation);
    expect(again.signal).toBe(first.signal);
  });

  it('treats the same id with another kind as another owner', () => {
    const lease = new DesktopLease();
    grantOf(lease, { id: 'x', kind: 'chat' });
    expect(lease.acquire({ id: 'x', kind: 'pilot' }).ok).toBe(false);
  });

  it('ends queued work on pause: the old grant stops being current and its signal aborts', () => {
    const lease = new DesktopLease();
    const queued = grantOf(lease, chatA);
    expect(lease.invalidate('code-a', 'paused')).toBe(true);
    expect(queued.signal.aborted).toBe(true);
    expect(queued.signal.reason).toBe('paused');
    expect(lease.isCurrent(queued)).toBe(false);
    expect(() => lease.assertCurrent(queued)).toThrow(DesktopLeaseError);
    // The holder keeps the desktop, but only under a new generation.
    const resumed = grantOf(lease, chatA);
    expect(resumed.generation).toBeGreaterThan(queued.generation);
    expect(lease.isCurrent(resumed)).toBe(true);
    expect(lease.acquire(chatB).ok).toBe(false);
  });

  it('frees the desktop on release and stop, and never reuses a generation', () => {
    const lease = new DesktopLease();
    const a = grantOf(lease, chatA);
    expect(lease.release('code-a', 'stopped')).toBe(true);
    expect(a.signal.reason).toBe('stopped');
    expect(lease.snapshot()).toBeNull();
    const b = grantOf(lease, chatB);
    expect(b.generation).toBeGreaterThan(a.generation);
    // A stale grant of a previous holder never becomes current again, even back with its owner.
    lease.release('code-b');
    const a2 = grantOf(lease, chatA);
    expect(lease.isCurrent(a)).toBe(false);
    expect(lease.isCurrent(a2)).toBe(true);
  });

  it('lets only the holder release or invalidate', () => {
    const lease = new DesktopLease();
    const a = grantOf(lease, chatA);
    expect(lease.release('code-b')).toBe(false);
    expect(lease.invalidate('code-b', 'paused')).toBe(false);
    expect(lease.isCurrent(a)).toBe(true);
  });

  it('hands over with no gap and ends the giver’s grant', () => {
    const lease = new DesktopLease();
    const p = grantOf(lease, pilot);
    const task: LeaseOwner = { id: 'task-9', kind: 'task' };
    const handed = lease.handOver(p, task);
    expect(handed.ok && lease.isCurrent(handed.grant)).toBe(true);
    expect(p.signal.reason).toBe('handed_over');
    expect(lease.acquire(pilot).ok).toBe(false);
    expect(() => lease.handOver(p, chatA)).toThrow(DesktopLeaseError);
  });

  it('lets only a free desktop or its holder be observed', () => {
    const lease = new DesktopLease();
    expect(lease.mayObserve(chatB)).toEqual({ ok: true, grant: null });
    grantOf(lease, chatA);
    expect(lease.mayObserve(chatA).ok).toBe(true);
    expect(lease.mayObserve(chatB).ok).toBe(false);
    expect(lease.mayObserve({ id: 'rec', kind: 'recorder' }).ok).toBe(false);
  });

  it('refuses owners a host did not identify properly', () => {
    const lease = new DesktopLease();
    expect(() => lease.acquire({ id: '', kind: 'chat' })).toThrow(DesktopLeaseError);
    expect(() => lease.acquire({ id: '   ', kind: 'chat' })).toThrow(DesktopLeaseError);
    expect(() => lease.acquire({ id: 'x'.repeat(257), kind: 'chat' })).toThrow(DesktopLeaseError);
    expect(() => lease.acquire({ id: 'x', kind: 'admin' as never })).toThrow(DesktopLeaseError);
  });

  it('cannot be fooled by a forged grant', () => {
    const lease = new DesktopLease();
    const real = grantOf(lease, chatA);
    const forged: LeaseGrant = { owner: chatB, generation: real.generation, signal: real.signal };
    expect(lease.isCurrent(forged)).toBe(false);
    expect(Object.isFrozen(real)).toBe(true);
  });

  it('tells subscribers about every change and survives a failing one', () => {
    const lease = new DesktopLease(() => 5);
    const seen: string[] = [];
    lease.subscribe(() => {
      throw new Error('broken listener');
    });
    const stop = lease.subscribe((snapshot, reason) => seen.push(`${reason}:${snapshot?.owner.id ?? '-'}:${snapshot?.generation ?? '-'}`));
    const a = grantOf(lease, chatA);
    lease.invalidate('code-a', 'takeover');
    lease.handOver(grantOf(lease, chatA), pilot);
    lease.release('pilot-1');
    stop();
    grantOf(lease, chatB);
    expect(a.generation).toBe(1);
    expect(seen).toEqual(['acquired:code-a:1', 'takeover:code-a:2', 'handed_over:pilot-1:3', 'released:-:-']);
  });
});
