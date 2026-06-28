import { describe, expect, it } from 'vitest';
import {
  evaluateSitePermission,
  hostnameMatchesPattern,
  normalizeSitePattern,
} from '../../../src/services/browser/sitePermissions.js';

describe('sitePermissions', () => {
  it('normalizes URLs, hostnames, ports, and wildcards', () => {
    expect(normalizeSitePattern('https://Mail.Google.com/mail/u/0')).toBe('mail.google.com');
    expect(normalizeSitePattern('*.Bank.com:443/login')).toBe('*.bank.com');
    expect(normalizeSitePattern('.example.org')).toBe('example.org');
    expect(normalizeSitePattern('')).toBeNull();
    expect(normalizeSitePattern('not a domain!!')).toBeNull();
  });

  it('matches subdomains safely without partial-label false positives', () => {
    expect(hostnameMatchesPattern('sub.bank.com', 'bank.com')).toBe(true);
    expect(hostnameMatchesPattern('bank.com', '*.bank.com')).toBe(true);
    expect(hostnameMatchesPattern('mybank.com', 'bank.com')).toBe(false);
  });

  it('prefers more specific hostname rules over parent domain rules', () => {
    const rules = [
      { pattern: 'company.com', policy: 'block' as const, updatedAt: 1 },
      { pattern: 'docs.company.com', policy: 'allow' as const, updatedAt: 2 },
    ];
    expect(evaluateSitePermission('https://admin.company.com/users', rules).policy).toBe('block');
    expect(evaluateSitePermission('https://docs.company.com/guide', rules).policy).toBe('allow');
    expect(evaluateSitePermission('https://unrelated.org', rules).policy).toBe('allow');
  });

  it('treats trailing-dot FQDNs like their plain hostname', () => {
    const rules = [{ pattern: 'bank.com', policy: 'block' as const, updatedAt: 1 }];
    expect(evaluateSitePermission('https://bank.com./login', rules).policy).toBe('block');
    expect(evaluateSitePermission('https://online.bank.com../x', rules).policy).toBe('block');
    expect(hostnameMatchesPattern('bank.com.', 'bank.com')).toBe(true);
    expect(hostnameMatchesPattern('bank.com', 'bank.com.')).toBe(true);
    expect(normalizeSitePattern('bank.com.')).toBe('bank.com');
    expect(normalizeSitePattern('*.bank.com.')).toBe('*.bank.com');
    expect(normalizeSitePattern('https://bank.com./')).toBe('bank.com');
  });

  it('lets an exact-host rule beat a parent rule regardless of order', () => {
    const rules = [
      { pattern: '*.bank.com', policy: 'block' as const, updatedAt: 1 },
      { pattern: 'docs.bank.com', policy: 'allow' as const, updatedAt: 2 },
      { pattern: 'bank.com', policy: 'block' as const, updatedAt: 3 },
    ];
    expect(evaluateSitePermission('https://docs.bank.com', rules)).toEqual({
      policy: 'allow',
      matchedPattern: 'docs.bank.com',
    });
    // The exact rule still covers its own subdomains as the longest matching suffix.
    expect(evaluateSitePermission('https://api.docs.bank.com', rules).policy).toBe('allow');
    expect(evaluateSitePermission('https://www.bank.com', rules).policy).toBe('block');
  });

  it('picks the most restrictive policy among equally specific matches', () => {
    const allow = { pattern: 'bank.com', policy: 'allow' as const, updatedAt: 1 };
    const block = { pattern: '*.bank.com', policy: 'block' as const, updatedAt: 2 };
    const ask = { pattern: '*.bank.com', policy: 'ask' as const, updatedAt: 3 };
    for (const rules of [[allow, block], [block, allow]]) {
      expect(evaluateSitePermission('https://bank.com', rules).policy).toBe('block');
      expect(evaluateSitePermission('https://www.bank.com', rules).policy).toBe('block');
    }
    expect(evaluateSitePermission('https://bank.com', [allow, ask]).policy).toBe('ask');
    expect(evaluateSitePermission('https://bank.com', [ask, allow]).policy).toBe('ask');
  });
});
