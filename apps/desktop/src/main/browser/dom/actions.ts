import type { DomArguments, DomRecording, DomRuntime, DomSelectors, DomState } from './types.js';

/** Create the fixed operation dispatcher; dependencies are passed explicitly for serialization. */
export function createDomActions(
  state: DomState,
  selectors: DomSelectors,
  recording: DomRecording
): DomRuntime['run'] {
  /** Check the native disabled property on element types that expose one. */
  function disabled(element: Element): boolean {
    return 'disabled' in element && Boolean(element.disabled);
  }

  /** Describe a bounded sample of page elements and refresh their interaction references. */
  function snapshot(id: string | undefined) {
    state.refs.clear();
    state.snapshot = id ?? '';
    const elements = [
      ...document.querySelectorAll(
        'a,button,input,textarea,select,[role="button"],[role="tab"],h1,h2,h3,article,li,tr'
      ),
    ]
      .filter(selectors.visible)
      .slice(0, 160);
    const nodes = elements.map((element, index) => {
      const ref = 'n' + index;
      state.refs.set(ref, element);
      const text =
        (element instanceof HTMLElement ? element.innerText : '') ||
        element.getAttribute('aria-label') ||
        element.getAttribute('placeholder') ||
        '';
      return {
        ref,
        tag: element.localName,
        ...(element instanceof HTMLSelectElement && {
          action: 'fill',
          selectedLabels: Array.from(element.selectedOptions).slice(0, 30).map((option) => option.label.slice(0, 200)),
          optionLabels: Array.from(element.options).slice(0, 30).map((option) => option.label.slice(0, 200)),
        }),
        classes: typeof element.className === 'string' ? element.className : undefined,
        name: element.getAttribute('name') || undefined,
        type: element.getAttribute('type') || undefined,
        selector: selectors.selector(element),
        text: text.trim().slice(0, 200),
        href: element.getAttribute('href') || undefined,
      };
    });
    // The page's own headings, in order, so the model can tell the main heading from the tab title
    // and from the body text. The Chrome extension's snapshot (`pageActions.js`) returns the same list.
    const headings = [...document.querySelectorAll('h1,h2,h3')]
      .filter(selectors.visible)
      .slice(0, 40)
      .map((heading) => ({
        level: Number(heading.localName.slice(1)),
        text: ((heading instanceof HTMLElement ? heading.innerText : '') || heading.textContent || '').trim().slice(0, 200),
      }))
      .filter((heading) => heading.text);
    return {
      snapshot_id: state.snapshot,
      url: location.href,
      title: document.title,
      headings,
      text: (document.body?.innerText || '').slice(0, 16000),
      nodes,
    };
  }

  /** Extract one requested value while rejecting sensitive input values. */
  function extract(node: Node, argument: DomArguments): unknown {
    if (selectors.sensitive(node)) throw new Error('Sensitive input values cannot be extracted.');
    if (argument.dataType === 'html') return node instanceof Element ? node.innerHTML : undefined;
    if (argument.dataType === 'value') return 'value' in node ? node.value : undefined;
    if (argument.dataType === 'href' || argument.dataType === 'src') {
      return node instanceof Element ? node.getAttribute(argument.dataType) : undefined;
    }
    if (argument.dataType === 'attribute') {
      if (!argument.attribute) throw new Error('Attribute name is required.');
      return node instanceof Element ? node.getAttribute(argument.attribute) : undefined;
    }
    return ((node instanceof HTMLElement ? node.innerText : '') || node.textContent || '').trim();
  }

  /**
   * Choose a `<select>` option by value or visible text. Native dropdown popups are drawn outside
   * the page, so neither clicks nor typing can reliably pick an option; setting it directly can.
   */
  function selectOption(element: HTMLSelectElement, value: string | undefined) {
    const wanted = (value ?? '').trim();
    const options = [...element.options];
    const text = (option: HTMLOptionElement) => option.label.trim();
    const match =
      options.find((option) => option.value === wanted) ??
      options.find((option) => text(option) === wanted) ??
      options.find((option) => text(option).toLowerCase() === wanted.toLowerCase()) ??
      options.find((option) => wanted !== '' && text(option).toLowerCase().includes(wanted.toLowerCase()));
    if (!match || match.matches(':disabled')) {
      const available = options.map((option) => '"' + text(option) + '"').slice(0, 30).join(', ');
      throw new Error('No enabled option matches "' + wanted + '". Available options: ' + available);
    }
    element.focus();
    element.selectedIndex = match.index;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return { selector: selectors.selector(element), recordable: !selectors.sensitive(element) };
  }

  /** Set the native input value and notify framework listeners without recording synthetic events. */
  function fill(element: Element, value: string | undefined) {
    if (element instanceof HTMLSelectElement) return selectOption(element, value);
    if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
      throw new Error('Target must be an input or textarea.');
    }
    element.focus();
    const prototype =
      element instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : HTMLTextAreaElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
    if (!setter) throw new Error('Target does not expose a native value setter.');
    setter.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return { selector: selectors.selector(element), recordable: !selectors.sensitive(element) };
  }

  /** Scroll the nearest wheel-scrollable ancestor under a viewport point, including nested panels. */
  function scrollAt(x: number, y: number, pixels: number) {
    let element = document.elementFromPoint(x, y);
    while (element && element !== document.scrollingElement) {
      const overflow = getComputedStyle(element).overflowY;
      if (/(auto|scroll|overlay)/.test(overflow) && element.scrollHeight > element.clientHeight) {
        const before = element.scrollTop;
        element.scrollBy({ top: pixels, behavior: 'instant' });
        if (element.scrollTop !== before) return;
        // A panel at its boundary chains wheel scrolling to its parent unless CSS opts out.
        if (getComputedStyle(element).overscrollBehaviorY !== 'auto') return;
      }
      element = element.parentElement;
    }
    window.scrollBy({ top: pixels, behavior: 'instant' });
  }

  /** Dispatch only supported page operations; interactive actions require one visible target. */
  function run(action: string, argument: DomArguments = {}): unknown {
    if (action === 'scroll_at')
      return scrollAt(argument.x ?? 0, argument.y ?? 0, argument.pixels ?? 0);
    if (action === 'input_pending') return recording.pending();
    if (action === 'clear_expected_input') {
      recording.clearExpected();
      return;
    }
    if (action === 'expect_input') {
      if (argument.expectedInput) recording.expect(argument.expectedInput);
      return;
    }
    if (action === 'input_context')
      return {
        url: location.href,
        documentId: performance.timeOrigin,
        width: innerWidth,
        height: innerHeight,
        scrollX,
        scrollY,
      };
    if (action === 'editable_focus') {
      const element = document.activeElement;
      return (
        element instanceof HTMLElement &&
        !selectors.sensitive(element) &&
        (element.isContentEditable ||
          ((element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) &&
            !element.disabled &&
            !element.readOnly))
      );
    }
    if (action === 'drain') return recording.drain();
    if (action === 'record') {
      recording.setEnabled(Boolean(argument.enabled));
      return;
    }
    if (action === 'snapshot') return snapshot(argument.id);
    if (action === 'scroll') {
      scrollBy(0, argument.pixels ?? 0);
      return;
    }
    const elements = selectors.query(argument.locator);
    if (action === 'exists')
      return elements.some(
        (element) =>
          selectors.visible(element) &&
          !disabled(element) &&
          element.getAttribute('aria-disabled') !== 'true'
      );
    if (action === 'extract') return elements.map((element) => extract(element, argument));
    if (elements.length !== 1)
      throw new Error(
        'Action selector must match exactly one element (matched ' + elements.length + ').'
      );
    const element = elements[0];
    if (!selectors.visible(element) || disabled(element))
      throw new Error('Target is hidden or disabled.');
    element.scrollIntoView({ block: 'center' });
    if (action === 'locate') {
      const box = element.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }
    if (action === 'click') {
      const target = selectors.selector(element);
      if (!(element instanceof HTMLElement)) throw new Error('Target does not support clicks.');
      element.click();
      return { selector: target };
    }
    if (action === 'fill') return fill(element, argument.value);
    throw new Error('Unsupported browser operation');
  }

  return run;
}
