import type {
  DomArguments,
  DomJournalEvent,
  DomRecording,
  DomSelectors,
  DomState,
} from './types.js';

/** Install trusted-interaction listeners once per document, independently of action execution. */
export function createDomRecording(state: DomState, selectors: DomSelectors): DomRecording {
  const expected: Array<
    NonNullable<DomArguments['expectedInput']> & { expires: number; acknowledged?: boolean }
  > = [];
  /** Ignore only the next matching agent event, never a whole interaction time window. */
  function consumeExpected(event: Event): boolean {
    const now = Date.now();
    for (let i = expected.length - 1; i >= 0; i--) {
      if (expected[i].expires < now) expected.splice(i, 1);
    }
    const index = expected.findIndex(
      (input) =>
        input.type === event.type &&
        (input.key === undefined || (event instanceof KeyboardEvent && event.key === input.key)) &&
        (input.x === undefined ||
          (event instanceof MouseEvent &&
            Math.abs(event.clientX - input.x) <= 1 &&
            Math.abs(event.clientY - input.y!) <= 1))
    );
    if (index < 0) return false;
    expected[index].acknowledged = true;
    expected.splice(index, 1);
    return true;
  }
  /** Keep manual-takeover and recorded interaction history bounded until the host drains it. */
  function journal(entry: DomJournalEvent): void {
    state.events.push(entry);
    if (state.events.length > 100) state.events.shift();
  }

  /** Notify the host of trusted input even when interaction recording is disabled. */
  function recordManualInput(event: Event): void {
    if (event.isTrusted && !consumeExpected(event)) journal({ manual: true });
  }

  addEventListener('pointerdown', recordManualInput, true);
  addEventListener('keydown', recordManualInput, true);
  addEventListener('wheel', recordManualInput, { capture: true, passive: true });
  addEventListener(
    'click',
    (event) => {
      if (consumeExpected(event) || !event.isTrusted || !state.recording) return;
      const element =
        event.target instanceof Element
          ? event.target.closest('a,button,input,select,[role="button"],[role="tab"]') ||
            event.target
          : null;
      if (element && !selectors.sensitive(element)) {
        journal({
          action: 'click',
          object_type: 'css',
          object: selectors.selector(element),
          wait: 300,
        });
      }
    },
    true
  );
  addEventListener(
    'change',
    (event) => {
      const element = event.target;
      if (!event.isTrusted || !state.recording || selectors.sensitive(element)) return;
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        journal({
          action: 'input',
          object_type: 'css',
          object: selectors.selector(element),
          value: element.value.slice(0, 10000),
        });
      }
    },
    true
  );

  return {
    /** Wait for actual delivery instead of assuming a fixed delay means input completed. */
    pending: () => expected.some((input) => input.type !== 'click' && !input.acknowledged),
    /** Remove unconsumed fingerprints before returning control to the user. */
    clearExpected: () => {
      expected.length = 0;
    },
    /** Register a short-lived, one-use event fingerprint before dispatching native input. */
    expect: (input) => {
      if (expected.length >= 20) expected.shift();
      expected.push({ ...input, expires: Date.now() + (input.type === 'click' ? 4000 : 3000) });
    },
    /** Consume events exactly once so polling does not replay prior user interactions. */
    drain: () => state.events.splice(0),
    /** Enable/disable interaction recording without disabling manual-takeover detection. */
    setEnabled: (enabled) => {
      state.recording = enabled;
    },
  };
}
