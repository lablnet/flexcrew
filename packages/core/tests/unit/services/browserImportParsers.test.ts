import { describe, expect, it } from 'vitest';
import {
  chromiumTimeToUnixMs,
  chromiumTimeToUnixSeconds,
  matchesDomainFilters,
  parseChromiumBookmarksJson,
  parseCookieImportFile,
  parseNetscapeBookmarksHtml,
  safariTimeToUnixMs,
} from '../../../src/services/browser/browserImportParsers.js';

describe('browserImportParsers', () => {
  it('converts Chromium and Safari timestamps accurately', () => {
    // 2024-01-01T00:00:00Z -> Unix 1704067200s
    const chromiumUs = (1704067200n + 11644473600n) * 1_000_000n;
    expect(chromiumTimeToUnixMs(chromiumUs)).toBe(1704067200_000);
    expect(chromiumTimeToUnixSeconds(chromiumUs)).toBe(1704067200);
    expect(chromiumTimeToUnixMs(0)).toBe(0);

    // Safari 2001-01-01 + 1000s
    expect(safariTimeToUnixMs(1000)).toBe((978_307_200 + 1000) * 1000);
  });

  it('parses Chromium Bookmarks JSON recursively and filters non-http URLs and domains', () => {
    const raw = JSON.stringify({
      roots: {
        bookmark_bar: {
          name: 'Bookmarks bar',
          children: [
            { type: 'url', name: 'GitHub', url: 'https://github.com/openai' },
            { type: 'url', name: 'Dangerous', url: 'javascript:alert(1)' },
            {
              type: 'folder',
              name: 'Work',
              children: [
                { type: 'url', name: 'Linear', url: 'https://linear.app/team' },
              ],
            },
          ],
        },
      },
    });

    const all = parseChromiumBookmarksJson(raw, 'Chrome');
    expect(all).toHaveLength(2);
    expect(all[0].url).toBe('https://github.com/openai');
    expect(all[1].folder).toBe('Bookmarks bar/Work');

    const filtered = parseChromiumBookmarksJson(raw, 'Chrome', ['linear.app']);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].title).toBe('Linear');
  });

  it('parses Netscape HTML bookmarks export', () => {
    const html = `
      <!DOCTYPE NETSCAPE-Bookmark-file-1>
      <DL><p>
        <DT><H3>Dev &amp; Tools</H3>
        <DL><p>
          <DT><A HREF="https://docs.github.com/en" ADD_DATE="1700000000">GitHub Docs</A>
          <DT><A HREF="file:///etc/passwd">Local</A>
        </DL><p>
      </DL><p>
    `;
    const parsed = parseNetscapeBookmarksHtml(html, 'Safari Export');
    expect(parsed).toHaveLength(1);
    expect(parsed[0].title).toBe('GitHub Docs');
    expect(parsed[0].folder).toBe('Dev & Tools');
    expect(parsed[0].createdAt).toBe(1700000000_000);
  });

  it('parses JSON cookie arrays, Playwright storageState, and Netscape cookies.txt', () => {
    const jsonCookies = JSON.stringify([
      { name: 'sid', value: 'abc', domain: '.github.com', path: '/', secure: true, httpOnly: true, sameSite: 'lax' },
      { name: 'other', value: 'xyz', domain: 'example.org', path: '/' },
    ]);
    const filteredJson = parseCookieImportFile(jsonCookies, ['github.com']);
    expect(filteredJson).toHaveLength(1);
    expect(filteredJson[0].name).toBe('sid');
    expect(filteredJson[0].httpOnly).toBe(true);

    const storageState = JSON.stringify({
      cookies: [{ name: 'tok', value: '123', domain: 'app.linear.app', expires: 1900000000 }],
    });
    const parsedState = parseCookieImportFile(storageState);
    expect(parsedState).toHaveLength(1);
    expect(parsedState[0].expirationDate).toBe(1900000000);

    const netscape = [
      '# Netscape HTTP Cookie File',
      '#HttpOnly_.github.com\tTRUE\t/\tTRUE\t1900000000\tsession\tsecret123',
      'example.com\tFALSE\t/\tFALSE\t0\tprefs\tdark',
    ].join('\n');
    const parsedTxt = parseCookieImportFile(netscape);
    expect(parsedTxt).toHaveLength(2);
    expect(parsedTxt[0].httpOnly).toBe(true);
    expect(parsedTxt[0].secure).toBe(true);
    expect(parsedTxt[0].value).toBe('secret123');
    expect(parsedTxt[1].httpOnly).toBe(false);
  });

  it('matches domain filters across leading dots, subdomains, and URLs', () => {
    expect(matchesDomainFilters('.api.github.com', ['github.com'])).toBe(true);
    expect(matchesDomainFilters('https://sub.linear.app/issues', ['*.linear.app'])).toBe(true);
    expect(matchesDomainFilters('evilgithub.com', ['github.com'])).toBe(false);
  });

  it('converts 17-digit string Chromium timestamps without precision loss', () => {
    // 2024-01-01T00:00:00.123456Z; Number() would round the trailing microseconds.
    const us = (1704067200n + 11644473600n) * 1_000_000n + 123_456n;
    expect(us.toString()).toHaveLength(17);
    expect(chromiumTimeToUnixMs(us.toString())).toBe(1704067200_123);
    expect(chromiumTimeToUnixSeconds(us.toString())).toBe(1704067200);
    expect(chromiumTimeToUnixMs('0')).toBe(0);
    expect(chromiumTimeToUnixMs('not-a-number')).toBe(0);
    expect(chromiumTimeToUnixMs('')).toBe(0);

    const raw = JSON.stringify({
      roots: { bar: { children: [{ type: 'url', name: 'A', url: 'https://a.example/', date_added: us.toString() }] } },
    });
    expect(parseChromiumBookmarksJson(raw)[0].createdAt).toBe(1704067200_123);
  });

  it('ignores non-string names/urls and caps Chromium folder depth', () => {
    const raw = JSON.stringify({
      roots: {
        bar: {
          name: { evil: true },
          children: [
            { type: 'url', name: 42, url: 'https://n.example/' },
            { type: 'url', name: 'Bad', url: ['https://x.example/'] },
            { name: ['f'], children: [{ type: 'url', name: 'Deep', url: 'https://d.example/' }] },
          ],
        },
      },
    });
    const parsed = parseChromiumBookmarksJson(raw);
    expect(parsed.map((b) => [b.title, b.folder])).toEqual([
      ['https://n.example/', ''],
      ['Deep', ''],
    ]);

    let node: Record<string, unknown> = { type: 'url', name: 'Bottom', url: 'https://bottom.example/' };
    for (let i = 0; i < 200; i++) node = { name: 'f', children: [node] };
    expect(parseChromiumBookmarksJson(JSON.stringify({ roots: { bar: node } }))).toEqual([]);
  });

  it('decodes &amp; last so escaped entities are not double-decoded', () => {
    const html = '<DT><H3>A &amp;lt; B</H3>\n<DT><A HREF="https://e.example/?a=1&amp;b=2">x &amp;amp; y &lt;3</A>';
    const [bookmark] = parseNetscapeBookmarksHtml(html);
    expect(bookmark.folder).toBe('A &lt; B');
    expect(bookmark.url).toBe('https://e.example/?a=1&b=2');
    expect(bookmark.title).toBe('x &amp; y <3');
  });

  it('keeps Netscape cookies with an empty value, including on the last line', () => {
    const netscape = [
      '# Netscape HTTP Cookie File',
      '',
      'example.com\tFALSE\t/\tFALSE\t0\tempty\t',
      '#HttpOnly_.example.com\tTRUE\t/\tTRUE\t0\tflag\t\r',
      'example.com\tFALSE\t/\tFALSE\t0\tlast\t',
    ].join('\n');
    const parsed = parseCookieImportFile(netscape);
    expect(parsed.map((c) => [c.name, c.value, c.httpOnly])).toEqual([
      ['empty', '', false],
      ['flag', '', true],
      ['last', '', false],
    ]);
  });
});
