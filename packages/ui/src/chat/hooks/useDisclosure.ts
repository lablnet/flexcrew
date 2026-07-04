import { useCallback, useState } from 'react';

/** Open/closed state for collapsible UI. Presentational components stay stateless. */
export function useDisclosure(initiallyOpen = false) {
  const [open, setOpen] = useState(initiallyOpen);
  const toggle = useCallback(() => setOpen(previous => !previous), []);
  return { open, toggle, setOpen };
}
