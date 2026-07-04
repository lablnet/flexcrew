import { lookup } from 'node:dns';
import { isIP } from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';
import { isPrivateAddress } from './urlGuard.js';

/**
 * `fetch` for calling user-supplied model endpoints. The address check happens inside the socket's DNS
 * lookup, i.e. on the exact IP the connection will use, so a hostname that resolves publicly during
 * validation and privately at request time (DNS rebinding) is still refused. Redirects are never followed.
 */
export function createGuardedFetch(allowPrivate: boolean): typeof fetch {
  const agent = new Agent({
    connect: {
      lookup: (hostname, options, callback) => {
        lookup(hostname, { ...options, all: true }, (error, addresses) => {
          if (error) return (callback as (e: Error) => void)(error);
          const list = addresses as Array<{ address: string; family: number }>;
          if (!allowPrivate && list.some((entry) => isPrivateAddress(entry.address))) {
            return (callback as (e: Error) => void)(new Error('Blocked: the endpoint resolves to a private address'));
          }
          if (options.all) return (callback as (e: null, a: unknown) => void)(null, list);
          return (callback as (e: null, a: string, f: number) => void)(null, list[0]!.address, list[0]!.family);
        });
      },
    },
  });

  return ((input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const host = new URL(raw).hostname.replace(/^\[|\]$/g, '');
    // IP literals skip DNS, so they have to be checked here.
    if (!allowPrivate && isIP(host) && isPrivateAddress(host)) return Promise.reject(new Error('Blocked: private address'));
    return undiciFetch(raw, { ...(init as object), dispatcher: agent, redirect: 'error' } as never) as unknown as Promise<Response>;
  }) as typeof fetch;
}
