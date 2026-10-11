/**
 * Turns the raw output of `overviewLine` into a short summary the agent can read at a glance. Pure
 * and forgiving: a section that is missing or unreadable is reported as unknown, never guessed.
 */
import { OVERVIEW_SECTIONS, type OverviewSection } from './serverCommands.js';
import { parsePackageManager } from './packageManagers.js';

/** The output split under its `### <name>` headings. Lines before the first heading are dropped. */
export function splitSections(output: string): Partial<Record<OverviewSection, string>> {
  const sections: Partial<Record<OverviewSection, string>> = {};
  let current: OverviewSection | null = null;
  const lines: string[] = [];
  const flush = () => { if (current) sections[current] = lines.join('\n').trim(); lines.length = 0; };
  for (const line of output.split(/\r?\n/)) {
    const heading = /^### ([a-z]+)$/.exec(line);
    if (heading && (OVERVIEW_SECTIONS as readonly string[]).includes(heading[1]!)) {
      flush();
      current = heading[1] as OverviewSection;
    } else if (current) {
      lines.push(line);
    }
  }
  flush();
  return sections;
}

/** Bytes in the largest fitting unit, one decimal: `1.5 GB`. */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/** Seconds as the two largest units: `3 days 4 hours`, `5 minutes`. */
export function formatDuration(seconds: number): string {
  const parts: string[] = [];
  const units: Array<[string, number]> = [['day', 86_400], ['hour', 3_600], ['minute', 60]];
  let rest = Math.floor(seconds);
  for (const [name, size] of units) {
    const count = Math.floor(rest / size);
    rest -= count * size;
    if (count > 0 && parts.length < 2) parts.push(`${count} ${name}${count === 1 ? '' : 's'}`);
  }
  return parts.join(' ') || 'less than a minute';
}

/** `PRETTY_NAME` from os-release, else `NAME VERSION`, else null. */
export function parseOsRelease(text: string | undefined): string | null {
  if (!text) return null;
  const values = new Map<string, string>();
  for (const line of text.split('\n')) {
    const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
    if (match) values.set(match[1]!, match[2]!.replace(/^["']|["']$/g, ''));
  }
  return values.get('PRETTY_NAME') || [values.get('NAME'), values.get('VERSION')].filter(Boolean).join(' ') || null;
}

/** Memory and swap from `/proc/meminfo` lines (values in kB). */
export function parseMemory(text: string | undefined): { total: number; available: number; swapTotal: number; swapFree: number } | null {
  if (!text) return null;
  // `Name:   1234 kB` lines, read once into bytes by name.
  const values = new Map<string, number>();
  for (const line of text.split('\n')) {
    const match = /^([A-Za-z]+):\s+(\d+)\s*kB/.exec(line.trim());
    if (match) values.set(match[1]!, Number(match[2]) * 1024);
  }
  const kb = (name: string) => values.get(name) ?? null;
  const total = kb('MemTotal');
  const available = kb('MemAvailable');
  if (total === null || available === null) return null;
  return { total, available, swapTotal: kb('SwapTotal') ?? 0, swapFree: kb('SwapFree') ?? 0 };
}

export interface DiskUse { mount: string; size: number; used: number; percent: number }

// Filesystems that are not disks: memory, kernel and container layers.
const NOT_DISKS = /^(tmpfs|devtmpfs|udev|overlay|shm|none|squashfs|efivarfs|cgroup2?|proc|sysfs)$/;

/** Real disks from `df -P -k`, fullest first. */
export function parseDisks(text: string | undefined): DiskUse[] {
  if (!text) return [];
  const disks: DiskUse[] = [];
  for (const line of text.split('\n').slice(1)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 6) continue;
    const [fs, size, used, , percent] = cols;
    const mount = cols.slice(5).join(' ');
    if (NOT_DISKS.test(fs!) || mount.startsWith('/snap/') || !mount.startsWith('/')) continue;
    const kSize = Number(size);
    if (!Number.isFinite(kSize) || kSize === 0) continue;
    disks.push({ mount, size: kSize * 1024, used: Number(used) * 1024, percent: Number.parseInt(String(percent), 10) });
  }
  return disks.sort((a, b) => b.percent - a.percent);
}

/** The summary `server_overview` returns. */
export function summarizeOverview(machine: string, output: string): string {
  const s = splitSections(output);
  const unknown = 'unknown';
  const lines = [`Machine: ${machine}`];
  lines.push(`System: ${[parseOsRelease(s.os), s.kernel].filter(Boolean).join(', ') || unknown}`);
  lines.push(`Signed in as: ${s.user || unknown}`);
  const uptime = Number(s.uptime?.split(/\s+/)[0]);
  const load = s.load?.split(/\s+/).slice(0, 3).join(' ');
  lines.push(`Up: ${Number.isFinite(uptime) && uptime > 0 ? formatDuration(uptime) : unknown}${load ? `, load ${load} (1, 5, 15 min)` : ''}`);
  const memory = parseMemory(s.memory);
  if (memory) {
    const used = memory.total - memory.available;
    const swapUsed = memory.swapTotal - memory.swapFree;
    lines.push(`Memory: ${formatBytes(used)} used of ${formatBytes(memory.total)} (${Math.round((used / memory.total) * 100)}%), swap ${formatBytes(swapUsed)} of ${formatBytes(memory.swapTotal)}`);
  } else {
    lines.push(`Memory: ${unknown}`);
  }
  const disks = parseDisks(s.disk);
  lines.push(disks.length
    ? `Disks: ${disks.slice(0, 8).map(disk => `${disk.mount} ${disk.percent}% (${formatBytes(disk.used)} of ${formatBytes(disk.size)})`).join('; ')}`
    : `Disks: ${unknown}`);
  const init = s.init?.split('\n')[0]?.trim();
  lines.push(`Init system: ${init ? (init === 'systemd' || init.endsWith('/systemd') ? 'systemd' : init) : unknown}`);
  lines.push(`Package manager: ${parsePackageManager(s.packages ?? '') ?? 'none found'}`);
  const failed = s.failed?.split('\n').map(line => line.trim().split(/\s+/)[0]).filter(Boolean) ?? [];
  lines.push(`Failed services: ${init && /systemd/.test(init) ? (failed.length ? failed.join(', ') : 'none') : 'not checked (no systemd)'}`);
  lines.push(s.ports ? `Listening ports:\n${s.ports}` : 'Listening ports: unknown (no ss or netstat, or not allowed)');
  return lines.join('\n');
}
