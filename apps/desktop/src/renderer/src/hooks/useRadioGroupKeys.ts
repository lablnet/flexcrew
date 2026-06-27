import { useRef, type KeyboardEvent } from 'react';
import { nextRovingIndex } from '../lib/roving.js';

/**
 * WAI-ARIA radio-group keyboard behaviour: only the selected option is tabbable, and arrow keys /
 * Home / End move the selection and focus together.
 */
export function useRadioGroupKeys<T extends string>(values: readonly T[], value: T, onChange: (next: T) => void) {
  const refs = useRef(new Map<T, HTMLButtonElement>());

  const register = (id: T) => (element: HTMLButtonElement | null) => {
    if (element) refs.current.set(id, element); else refs.current.delete(id);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const target = nextRovingIndex(event.key, values.indexOf(value), values.length);
    if (target === null) return;
    event.preventDefault();
    const next = values[target]!;
    onChange(next);
    refs.current.get(next)?.focus();
  };

  return { register, onKeyDown, tabIndexFor: (id: T) => (id === value ? 0 : -1) };
}
