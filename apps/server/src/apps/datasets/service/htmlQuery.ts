/**
 * A small HTML reader for extraction templates: enough to find elements with simple CSS selectors and read their
 * text or an attribute. It does not run scripts, so pages that build their content in the browser give nothing.
 */
export interface HtmlNode { tag: string; attrs: Record<string, string>; children: HtmlNode[]; text: string; parent: HtmlNode | null }

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW_TEXT = new Set(['script', 'style']);
const MAX_NODES = 50_000;

const decode = (s: string): string => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

function parseAttrs(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of source.matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    attrs[m[1]!.toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
}

export function parseHtml(html: string): HtmlNode {
  const root: HtmlNode = { tag: '#root', attrs: {}, children: [], text: '', parent: null };
  let current = root;
  let count = 0;
  const pattern = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-zA-Z][^\s>]*)\s*>|<([a-zA-Z][^\s/>]*)([^>]*?)(\/?)>|([^<]+|<)/gi;
  const lower = html.toLowerCase();
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(html)) !== null) {
    if (++count > MAX_NODES) break;
    if (m[1]) {
      const tag = m[1].toLowerCase();
      for (let n: HtmlNode | null = current; n && n !== root; n = n.parent) if (n.tag === tag) { current = n.parent ?? root; break; }
    } else if (m[2]) {
      const tag = m[2].toLowerCase();
      const node: HtmlNode = { tag, attrs: parseAttrs(m[3] ?? ''), children: [], text: '', parent: current };
      current.children.push(node);
      if (RAW_TEXT.has(tag)) {
        const end = lower.indexOf(`</${tag}`, (m.index ?? 0) + m[0].length);
        // Script and style bodies are skipped by moving the regex past them.
        if (end > 0) pattern.lastIndex = end;
      } else if (!VOID.has(tag) && !m[4]) current = node;
    } else if (m[5] !== undefined && m[5] !== '<') {
      const text = decode(m[5]);
      if (text.trim()) current.children.push({ tag: '#text', attrs: {}, children: [], text, parent: current });
    }
  }
  return root;
}

interface Simple { tag?: string; id?: string; classes: string[]; attrs: Array<{ name: string; value?: string }> }

function parseSimple(token: string): Simple | null {
  const out: Simple = { classes: [], attrs: [] };
  let rest = token;
  const lead = /^([a-zA-Z][\w-]*|\*)/.exec(rest);
  if (lead) { if (lead[1] !== '*') out.tag = lead[1]!.toLowerCase(); rest = rest.slice(lead[0].length); }
  while (rest) {
    const m = /^(?:#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\])/.exec(rest);
    if (!m) return null;
    if (m[1]) out.id = m[1];
    else if (m[2]) out.classes.push(m[2]);
    else if (m[3]) {
      const value = m[4] ?? m[5] ?? m[6];
      out.attrs.push({ name: m[3].toLowerCase(), ...(value !== undefined ? { value } : {}) });
    }
    rest = rest.slice(m[0].length);
  }
  return out;
}

const matches = (node: HtmlNode, s: Simple): boolean =>
  (!s.tag || node.tag === s.tag) && (!s.id || node.attrs.id === s.id)
  && s.classes.every((c) => (node.attrs.class ?? '').split(/\s+/).includes(c))
  && s.attrs.every((a) => (a.value === undefined ? a.name in node.attrs : node.attrs[a.name] === a.value));

/** Parses `div.card > a` style selectors: tag, `#id`, `.class`, `[attr]`, `[attr=value]`, descendant (space) and child (`>`). Null when unsupported. */
export function parseSelector(selector: string): Array<{ simple: Simple; child: boolean }> | null {
  const tokens = selector.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/).filter(Boolean);
  if (!tokens.length || tokens.length > 8) return null;
  const parts: Array<{ simple: Simple; child: boolean }> = [];
  let child = false;
  for (const token of tokens) {
    if (token === '>') { child = true; continue; }
    const simple = parseSimple(token);
    if (!simple) return null;
    parts.push({ simple, child });
    child = false;
  }
  return parts.length ? parts : null;
}

function matchesChain(node: HtmlNode, parts: ReturnType<typeof parseSelector> & {}, index: number, scope: HtmlNode): boolean {
  const part = parts[index]!;
  if (!matches(node, part.simple)) return false;
  if (index === 0) return true;
  if (part.child) return node.parent !== null && node.parent !== scope.parent && matchesChain(node.parent, parts, index - 1, scope);
  for (let up = node.parent; up && up !== scope.parent; up = up.parent) if (matchesChain(up, parts, index - 1, scope)) return true;
  return false;
}

/** Elements under `scope` (not the scope itself) matching the selector, in document order. Unsupported selectors give []. */
export function selectAll(scope: HtmlNode, selector: string): HtmlNode[] {
  const parts = parseSelector(selector);
  if (!parts) return [];
  const found: HtmlNode[] = [];
  const walk = (node: HtmlNode): void => {
    for (const child of node.children) {
      if (child.tag === '#text') continue;
      if (matchesChain(child, parts, parts.length - 1, scope)) found.push(child);
      walk(child);
    }
  };
  walk(scope);
  return found;
}

export function textContent(node: HtmlNode): string {
  const parts: string[] = [];
  const walk = (n: HtmlNode): void => { if (n.tag === '#text') parts.push(n.text); else n.children.forEach(walk); };
  walk(node);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}
