import { useEffect, type RefObject } from 'react';

/**
 * Report an element's natural height whenever it changes (a window that fits its content).
 * With `scroll`, a part of it that scrolls once the window reaches its limit, the hidden part is
 * counted too, so the window can grow again when the content does.
 */
export function useReportHeight(ref: RefObject<HTMLElement | null>, report: (height: number) => void, scroll?: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const scroller = scroll?.current ?? null;
    const send = () => {
      const hidden = scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : 0;
      report(Math.ceil(element.getBoundingClientRect().height + hidden));
    };
    send();
    const observer = new ResizeObserver(send);
    observer.observe(element);
    // The scrolling part keeps its size while what is inside it grows: watch its content too.
    for (const child of Array.from(scroller?.children ?? [])) observer.observe(child);
    // A zoom change keeps the content's own height but the window must follow it: the page sees a resize then.
    const view = element.ownerDocument.defaultView;
    view?.addEventListener('resize', send);
    return () => {
      observer.disconnect();
      view?.removeEventListener('resize', send);
    };
  }, [ref, report, scroll]);
}
