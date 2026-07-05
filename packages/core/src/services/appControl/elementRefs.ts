import { StaleRefError } from './errors.js';

interface PageRefs {
  refs: Set<string>;
  hasSnapshot: boolean;
  navigatedSinceSnapshot: boolean;
}

/**
 * The element-reference rule: a ref is valid only if the latest snapshot of its page handed it out
 * and the page has not navigated since (the same rule as the DataHub visual controls). Acting on a
 * remembered ref could otherwise hit a different element.
 */
export class ElementRefs {
  private readonly pages = new Map<string, PageRefs>();

  /** A new snapshot replaces every ref of that page; it is the only thing that makes refs valid. */
  recordSnapshot(pageId: string, refs: readonly string[]): void {
    this.pages.set(pageId, { refs: new Set(refs), hasSnapshot: true, navigatedSinceSnapshot: false });
  }

  /** A navigation replaces the document, so every ref handed out for that page is void. */
  noteNavigated(pageId: string): void {
    const state = this.pages.get(pageId);
    if (!state) return;
    state.refs.clear();
    state.navigatedSinceSnapshot = true;
  }

  /** Throws `StaleRefError` unless `ref` belongs to the current snapshot of `pageId`. */
  assertCurrent(pageId: string, ref: string): void {
    const state = this.pages.get(pageId);
    if (!state?.hasSnapshot) {
      throw new StaleRefError('Take a snapshot of this page first; refs come from the latest snapshot.');
    }
    if (state.navigatedSinceSnapshot) {
      throw new StaleRefError(`The page navigated after the snapshot, so ref "${ref}" is stale. Take a new snapshot.`);
    }
    if (!state.refs.has(ref)) {
      throw new StaleRefError(`Ref "${ref}" is not in the latest snapshot of this page. Take a new snapshot.`);
    }
  }
}
