import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DesignDocument } from '@flexcrew/core/types/design.js';
import { buildPrototypeHtml } from '@flexcrew/core/services/design/designHtml.js';

/** Opens the prototype player and builds its HTML (the same page the HTML export writes). */
export function useDesignPrototype(document: DesignDocument | null | undefined) {
  const [open, setOpen] = useState(false);
  const html = useMemo(() => {
    if (!open || !document?.artboards.length) return null;
    try {
      return buildPrototypeHtml(document);
    } catch {
      return null;
    }
  }, [open, document]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    // The prototype page asks to close (Escape on its first screen) because it owns the keyboard focus.
    const onMessage = (e: MessageEvent) => {
      if ((e.data as { type?: string } | null)?.type === 'flexcrew-design-exit') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('message', onMessage);
    };
  }, [open]);
  return {
    open,
    html,
    play: useCallback(() => setOpen(true), []),
    close: useCallback(() => setOpen(false), []),
  };
}
