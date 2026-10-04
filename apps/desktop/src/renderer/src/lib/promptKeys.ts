import type { KeyboardEvent } from 'react';

/** Escape on a prompt card answers it the way closing its dialog did (Deny / Cancel). */
export function onEscape(action: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    action();
  };
}
