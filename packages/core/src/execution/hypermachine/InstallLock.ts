import * as fs from 'node:fs/promises';
import * as path from 'node:path';

/** A lock older than this is assumed abandoned even if its pid was recycled by an unrelated process. */
const STALE_AFTER_MS = 60 * 60 * 1000;
const OWNER_FILE = 'owner.json';

function processAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}

/** Whether the recorded owner can no longer be running (crashed installer) or the lock is simply too old. */
async function isStale(lock: string): Promise<boolean> {
  try {
    const owner = JSON.parse(await fs.readFile(path.join(lock, OWNER_FILE), 'utf8')) as { pid?: unknown; createdAt?: unknown };
    if (typeof owner.createdAt === 'number' && Date.now() - owner.createdAt > STALE_AFTER_MS) return true;
    return typeof owner.pid === 'number' && !processAlive(owner.pid);
  } catch {
    // A lock with no readable owner can only come from an interrupted acquire; fall back to its age.
    try { return Date.now() - (await fs.stat(lock)).mtimeMs > STALE_AFTER_MS; } catch { return false; }
  }
}

/**
 * Single-installer lock shared by every runtime installer. Only `EEXIST` means "someone else is installing";
 * other failures (permissions, read-only volume) are reported as themselves, and a crashed installer's lock
 * is reclaimed instead of blocking installs forever.
 */
export async function acquireInstallLock(root: string, busyMessage: string): Promise<() => Promise<void>> {
  const lock = path.join(root, 'install.lock');
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.mkdir(lock, { mode: 0o700 });
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (attempt > 0 || !(await isStale(lock))) throw new Error(busyMessage);
      await fs.rm(lock, { recursive: true, force: true });
    }
  }
  try { await fs.writeFile(path.join(lock, OWNER_FILE), JSON.stringify({ pid: process.pid, createdAt: Date.now() }), { mode: 0o600 }); }
  catch (error) { await fs.rm(lock, { recursive: true, force: true }); throw error; }
  return () => fs.rm(lock, { recursive: true, force: true });
}

/** Remove superseded version directories; best effort, because the active install must never fail on cleanup. */
export async function pruneVersions(root: string, keep: string, remove: (id: string) => Promise<void> = id => fs.rm(path.join(root, 'versions', id), { recursive: true, force: true })): Promise<void> {
  let entries: string[];
  try { entries = await fs.readdir(path.join(root, 'versions')); } catch { return; }
  for (const id of entries) {
    if (id === keep || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)) continue;
    try { await remove(id); } catch { /* retried by the next successful install */ }
  }
}
