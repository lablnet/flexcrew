import type { BrowserElementPick } from '@flexcrew/core/types/datahubBuilder.js';
import type { DomSelectors } from './types.js';

/** Build selection metadata from real DOM relationships; dependencies remain explicit for serialization. */
export function createPickerTargets(selectors: DomSelectors) {
  /** Quote arbitrary DOM attribute text as an XPath literal without evaluating page-supplied code. */
  function literal(value: string): string {
    return value.includes("'")
      ? 'concat(' +
          value
            .split("'")
            .map((part) => "'" + part + "'")
            .join(', "\'", ') +
          ')'
      : "'" + value + "'";
  }
  /** Describe a deterministic DOM path, optionally anchored at an observed unique ID. */
  function xpath(element: Element): string {
    if (element.id && document.querySelectorAll('#' + CSS.escape(element.id)).length === 1)
      return '//*[@id=' + literal(element.id) + ']';
    const parent = element.parentElement;
    const index = parent
      ? [...parent.children]
          .filter((peer) => peer.localName === element.localName)
          .indexOf(element) + 1
      : 1;
    return (
      (parent ? xpath(parent) : '') +
      '/*[local-name()=' +
      literal(element.localName) +
      '][' +
      index +
      ']'
    );
  }
  /** Keep each field relative to its own record so missing optional fields cannot shift later rows. */
  function relative(element: Element, root: Element): string {
    const parts: string[] = [];
    for (
      let current: Element | null = element;
      current && current !== root;
      current = current.parentElement
    ) {
      const classes = [...current.classList]
        .filter((name) => !/^(active|selected|hover|focus|is-)/i.test(name))
        .slice(0, 4);
      const peers = [...current.parentElement!.children].filter(
        (peer) =>
          peer.localName === current!.localName &&
          classes.every((name) => peer.classList.contains(name))
      );
      const predicates = classes.map(
        (name) =>
          'contains(concat(" ",normalize-space(@class)," "),' + literal(' ' + name + ' ') + ')'
      );
      const path =
        '/*[local-name()=' +
        literal(current.localName) +
        (predicates.length ? ' and ' + predicates.join(' and ') : '') +
        ']';
      parts.unshift(path + (peers.length > 1 ? '[' + (peers.indexOf(current) + 1) + ']' : ''));
    }
    return parts.join('');
  }
  /** Identify repeated sibling records using observed tags/classes and a shared parent, not global tag guesses. */
  function group(element: Element): BrowserElementPick['group'] {
    for (
      let root: Element | null = element;
      root && root.parentElement;
      root = root.parentElement
    ) {
      if (
        !['article', 'li', 'tr', 'div', 'section'].includes(root.localName) &&
        root.getAttribute('role') !== 'row'
      )
        continue;
      const parent = root.parentElement;
      const classes = [...root.classList]
        .filter((name) => !/^(active|selected|hover|focus|is-)/i.test(name))
        .slice(0, 4);
      const suffix = root.localName + classes.map((name) => '.' + CSS.escape(name)).join('');
      const selector = selectors.selector(parent) + ' > ' + suffix;
      const peers = [...document.querySelectorAll(selector)];
      if (peers.length < 2 || peers.length > 1000 || !peers.includes(root)) continue;
      const predicate = classes.map(
        (name) =>
          'contains(concat(" ",normalize-space(@class)," "),' + literal(' ' + name + ' ') + ')'
      );
      const rootPath =
        xpath(parent) +
        '/*[local-name()=' +
        literal(root.localName) +
        (predicate.length ? ' and ' + predicate.join(' and ') : '') +
        ']';
      return {
        selector,
        xpath: rootPath,
        relativeXPath: relative(element, root),
        count: peers.length,
      };
    }
    return undefined;
  }
  /** Reject editable/sensitive targets and capture bounded text or link/image attributes only. */
  function describe(raw: Element): Omit<BrowserElementPick, 'id'> {
    if (raw.closest('input,textarea,select,[contenteditable]'))
      throw new Error('Input and editable values cannot be selected.');
    const element = raw.closest('a') ?? raw;
    if (
      element.matches('html,body,iframe,script,style') ||
      element.closest('input,textarea,select,[contenteditable]') ||
      selectors.sensitive(element) ||
      element.querySelector('input,textarea,select,[contenteditable]')
    )
      throw new Error('Select page content, not an input, editable area, or embedded frame.');
    const selector = selectors.selector(element);
    if (
      selector.length > 1000 ||
      document.querySelectorAll(selector).length !== 1 ||
      document.querySelector(selector) !== element
    )
      throw new Error('This element cannot be targeted reliably. Select another content element.');
    const href = element.getAttribute('href');
    const src = element.getAttribute('src');
    return {
      url: location.href,
      baseUrl: document.baseURI,
      documentId: performance.timeOrigin,
      selector,
      tag: element.localName,
      text: ((element instanceof HTMLElement ? element.innerText : element.textContent) ?? '')
        .trim()
        .slice(0, 300),
      ...(href !== null ? { href: href.slice(0, 2000) } : {}),
      ...(src !== null ? { src: src.slice(0, 2000) } : {}),
      group: group(element),
    };
  }
  return { describe };
}
