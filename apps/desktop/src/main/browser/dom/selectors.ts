import type { DomLocator, DomSelectors, DomState } from './types.js';

/**
 * Build DOM lookup helpers inside the page's isolated world.
 * Keep runtime dependencies inside this factory: Electron serializes its compiled function.
 */
export function createDomSelectors(state: DomState): DomSelectors {
  /** Build an ID-anchored CSS path, disambiguating repeated sibling tags by position. */
  function selector(element: Element): string {
    if (element.id) return '#' + CSS.escape(element.id);
    const parts: string[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) {
      const tagName = node.localName;
      let part = tagName;
      if (node.id) {
        parts.unshift('#' + CSS.escape(node.id));
        break;
      }
      if (node.parentElement) {
        const peers = [...node.parentElement.children].filter((peer) => peer.localName === tagName);
        if (peers.length > 1) part += ':nth-of-type(' + (peers.indexOf(node) + 1) + ')';
      }
      parts.unshift(part);
    }
    return parts.join(' > ');
  }

  /** Exclude password-like inputs from value extraction and recorded workflows. */
  function sensitive(element: unknown): boolean {
    return (
      element instanceof HTMLInputElement &&
      (element.type === 'password' ||
        /password|secret|token|credit|card|otp/i.test(
          element.name + ' ' + element.id + ' ' + element.autocomplete
        ))
    );
  }

  /** Resolve bounded CSS/XPath matches, or an element reference from the current snapshot. */
  function query(locator?: DomLocator): Node[] {
    if (!locator) throw new Error('Locator is required.');
    if (locator.ref) {
      if (locator.snapshot_id !== state.snapshot)
        throw new Error('Stale snapshot. Take a fresh snapshot.');
      const element = state.refs.get(locator.ref);
      if (!element || !element.isConnected)
        throw new Error('Stale node reference. Take a fresh snapshot.');
      return [element];
    }
    const value = locator.value;
    if (!value || value.length > 1000) throw new Error('Invalid selector');
    if (locator.type === 'xpath') {
      const result = document.evaluate(
        value,
        document,
        null,
        XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
        null
      );
      return Array.from({ length: Math.min(result.snapshotLength, 10000) }, (_, index) =>
        result.snapshotItem(index)
      ).filter((node): node is Node => node !== null);
    }
    const css =
      locator.type === 'id'
        ? '#' + CSS.escape(value)
        : locator.type === 'class'
          ? value
              .trim()
              .split(/\s+/)
              .map((name) => '.' + CSS.escape(name))
              .join('')
          : locator.type === 'name'
            ? '[name="' + CSS.escape(value) + '"]'
            : value;
    return [...document.querySelectorAll(css)].slice(0, 10000);
  }

  /** Check rendered layout/visibility; this does not guarantee an unobstructed viewport position. */
  function visible(node: Node): node is Element {
    return (
      node instanceof Element &&
      node.getClientRects().length > 0 &&
      getComputedStyle(node).visibility !== 'hidden'
    );
  }

  return { selector, sensitive, query, visible };
}
