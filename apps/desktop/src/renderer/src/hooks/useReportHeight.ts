import { useEffect, type RefObject } from 'react';

/** Report an element's height whenever it changes (a window that fits its content). */
export function useReportHeight(ref: RefObject<HTMLElement | null>, report: (height: number) => void): void {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const send = () => report(Math.ceil(element.getBoundingClientRect().height));
    send();
    const observer = new ResizeObserver(send);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, report]);
}
