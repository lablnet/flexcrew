const BLOCKED_TAGS = new Set(['script', 'iframe', 'object', 'embed', 'link', 'meta']);
const URL_ATTRS = new Set(['href', 'xlink:href', 'src', 'action', 'formaction']);

function isUnsafeUrl(value: string): boolean {
  const normalized = value.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  return normalized.startsWith('javascript:') || normalized.startsWith('vbscript:') || normalized.startsWith('data:text/html');
}

/**
 * Parse and sanitize an SVG markup string into a detached `<svg>` element
 * suitable for mounting into the DOM without `innerHTML`.
 */
export function parseSafeSvgElement(svgMarkup: string, targetDocument: Document): SVGSVGElement | null {
  if (!svgMarkup.trim()) return null;

  const parser = new DOMParser();
  const parsed = parser.parseFromString(svgMarkup, 'image/svg+xml');
  const root = parsed.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'svg') {
    return null;
  }

  const toRemove: Element[] = [];
  const walker = parsed.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let current: Node | null = walker.currentNode;
  while (current) {
    if (current instanceof Element) {
      const tag = current.tagName.toLowerCase();
      if (BLOCKED_TAGS.has(tag)) {
        toRemove.push(current);
      } else {
        for (const attr of Array.from(current.attributes)) {
          const name = attr.name.toLowerCase();
          if (name.startsWith('on') || (URL_ATTRS.has(name) && isUnsafeUrl(attr.value))) {
            current.removeAttribute(attr.name);
          }
        }
      }
    }
    current = walker.nextNode();
  }

  for (const node of toRemove) {
    node.remove();
  }

  const imported = targetDocument.importNode(root, true);
  return imported instanceof SVGSVGElement ? imported : null;
}
