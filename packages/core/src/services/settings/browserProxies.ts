import { z } from 'zod';

const proxyAddress = z.string().trim().refine(value => {
  try {
    const url = new URL(value);
    return ['http:', 'https:', 'socks5:'].includes(url.protocol) && !!url.hostname &&
      !url.username && !url.password && !url.search && !url.hash &&
      (!url.pathname || url.pathname === '/');
  } catch {
    return false;
  }
}, 'Enter an HTTP, HTTPS or SOCKS5 proxy address without credentials or a path.');

const profile = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, 'Give each proxy a name.'),
  url: proxyAddress,
  username: z.string(),
  bypass: z.string(),
});

export const storedBrowserProxies = z.object({
  activeId: z.string().uuid().nullable(),
  profiles: z.array(profile.extend({ passwordId: z.string().uuid().optional() })),
});

export const browserProxyChanges = z.object({
  activeId: z.string().uuid().nullable(),
  profiles: z.array(profile.extend({ password: z.string().optional(), removePassword: z.boolean().optional() })),
}).superRefine(({ activeId, profiles }, context) => {
  const ids = new Set(profiles.map(item => item.id));
  if (ids.size !== profiles.length || (activeId !== null && !ids.has(activeId)))
    context.addIssue({ code: 'custom', message: 'Choose a proxy from the saved list.' });
});

export type StoredBrowserProxies = z.infer<typeof storedBrowserProxies>;
export type BrowserProxyChanges = z.infer<typeof browserProxyChanges>;
export interface BrowserProxyList {
  activeId: string | null;
  profiles: Array<z.infer<typeof profile> & { hasPassword: boolean }>;
}
