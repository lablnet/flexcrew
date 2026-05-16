import { validateBrowserUrl } from './nativeTemplateValidation.js';

/** Resolve an actual href using standard browser URL semantics, including relative paths and base tags. */
export function resolveBrowserLink(value: string, baseUrl: string): string {
  const link = value.trim();
  if (!link) throw new Error('This link is empty. Choose a link with a destination.');
  try {
    return validateBrowserUrl(new URL(link, baseUrl || undefined).href);
  } catch {
    throw new Error(
      'This link cannot be opened. Choose an HTTP(S) link or a valid path on the source website.'
    );
  }
}

/** Interpret address-bar input as a full URL, a hostname, or a path relative to the current page. */
export function resolveBrowserAddress(value: string, currentUrl?: string): string {
  const address = value.trim();
  if (!address) throw new Error('Enter a website URL or a page path.');
  if (/^https?:\/\//i.test(address)) return resolveBrowserLink(address, address);
  if (address.startsWith('//'))
    return resolveBrowserLink(address, currentUrl || 'https://example.invalid');
  const host = /^(?:localhost|(?:[\w-]+\.)+[\w-]+|\[[\da-f:]+\])(?::\d+)?(?:[/?#]|$)/i;
  if (host.test(address))
    return resolveBrowserLink('https://' + address, 'https://example.invalid');
  if (/^[a-z][a-z\d+.-]*:/i.test(address)) throw new Error('Only HTTP(S) websites can be opened.');
  if (!currentUrl || !/^https?:\/\//i.test(currentUrl))
    throw new Error('Open a website URL before entering a relative page path.');
  return resolveBrowserLink(address, currentUrl);
}
