import type {
  BrowserSitePermission,
  SitePermissionPolicy,
} from '../../types/browserProfiles.js';

/**
 * Normalize a user-supplied domain pattern (URL, hostname, or wildcard `*.example.com`)
 * into a canonical lowercase pattern. Returns null for empty or invalid input.
 */
export function normalizeSitePattern(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  let host = trimmed;
  if (host.includes('://')) {
    try {
      host = new URL(host).hostname.toLowerCase();
    } catch {
      return null;
    }
  } else {
    // Strip path/query/port if someone pasted `example.com/path` or `example.com:8080`.
    host = host.split('/')[0] ?? '';
    host = host.split('?')[0] ?? '';
    host = host.split('#')[0] ?? '';
    host = host.replace(/:\d+$/, '');
  }

  host = stripDots(host);
  if (!host || host.length > 255) return null;

  const isWildcard = host.startsWith('*.');
  const bare = isWildcard ? host.slice(2) : host;
  if (!bare || !/^[a-z0-9.-]+$/.test(bare) || bare.startsWith('.') || bare.endsWith('.') || bare.includes('..')) {
    return null;
  }

  return isWildcard ? `*.${bare}` : bare;
}

/**
 * Remove leading and trailing dots. A trailing dot denotes a fully qualified name
 * (`bank.com.` resolves to the same host as `bank.com`), so rules must not be
 * bypassable by appending one.
 */
function stripDots(host: string): string {
  return host.replace(/^\.+/, '').replace(/\.+$/, '');
}

/** Extract the lowercase hostname (without FQDN trailing dot) from a URL, or null for invalid or non-web URLs. */
export function extractHostname(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return stripDots(parsed.hostname.toLowerCase()) || null;
  } catch {
    return null;
  }
}

/** The domain a pattern covers: lowercase, without `*.` prefix or surrounding dots. */
function patternBase(pattern: string): string {
  const normalized = pattern.trim().toLowerCase();
  return stripDots(normalized.startsWith('*.') ? normalized.slice(2) : normalized);
}

/** Restrictiveness used to break ties between equally specific rules. */
const POLICY_RESTRICTIVENESS: Record<SitePermissionPolicy, number> = { allow: 0, ask: 1, block: 2 };

/**
 * Check whether a hostname matches a normalized site pattern.
 * - Exact pattern `example.com` matches `example.com` and any subdomain (`sub.example.com`).
 * - Wildcard pattern `*.example.com` matches `example.com` and any subdomain (`sub.example.com`).
 */
export function hostnameMatchesPattern(hostname: string, pattern: string): boolean {
  const normalizedHost = stripDots(hostname.trim().toLowerCase());
  const base = patternBase(pattern);
  if (!normalizedHost || !base) return false;

  return normalizedHost === base || normalizedHost.endsWith(`.${base}`);
}

/**
 * Evaluate the effective agent permission policy for a URL against configured rules.
 * - A rule whose domain equals the hostname beats any parent-domain rule.
 * - Otherwise the longest matching domain wins (`app.bank.com` beats `bank.com`).
 * - Among equally specific matches (e.g. `bank.com` and `*.bank.com` for `bank.com`),
 *   the most restrictive policy wins (block > ask > allow), so rule order can never
 *   loosen protection.
 * Defaults to `'allow'` when no rule matches.
 */
export function evaluateSitePermission(
  url: string,
  rules: readonly BrowserSitePermission[]
): { policy: SitePermissionPolicy; matchedPattern?: string } {
  const hostname = extractHostname(url);
  if (!hostname) return { policy: 'allow' };

  let best: BrowserSitePermission | null = null;
  let bestSpecificity = -1;

  for (const rule of rules) {
    if (!hostnameMatchesPattern(hostname, rule.pattern)) continue;
    const base = patternBase(rule.pattern);
    // Base lengths never exceed 255, so the exact-match bonus always dominates.
    const specificity = (base === hostname ? 1000 : 0) + base.length;
    const moreSpecific = specificity > bestSpecificity;
    const tieButStricter =
      specificity === bestSpecificity &&
      best !== null &&
      POLICY_RESTRICTIVENESS[rule.policy] > POLICY_RESTRICTIVENESS[best.policy];
    if (moreSpecific || tieButStricter) {
      bestSpecificity = specificity;
      best = rule;
    }
  }

  if (!best) return { policy: 'allow' };
  return { policy: best.policy, matchedPattern: best.pattern };
}
