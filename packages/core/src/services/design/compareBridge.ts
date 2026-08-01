import type { DesignComparer } from '../../types/designComparer.js';

let comparer: DesignComparer | null = null;

/** Install or remove the host's design comparer, keeping core free of Electron. */
export function setDesignComparer(next: DesignComparer | null): void {
  comparer = next;
}

export function getDesignComparer(): DesignComparer | null {
  return comparer;
}
