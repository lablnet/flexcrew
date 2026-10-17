const hosts = new Set<string>();

/** Keep bounded, in-memory hostnames only. Never retain paths, queries or website credentials. */
export function recordPrivateBrowserBlock(value: string): void {
  try {
    const url = new URL(value);
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)) return;
    if (hosts.size >= 100) hosts.delete(hosts.values().next().value!);
    hosts.add(url.hostname);
  } catch { /* malformed requests have no safe hostname to show */ }
}

export function privateBlockedSites(): string[] { return [...hosts]; }
