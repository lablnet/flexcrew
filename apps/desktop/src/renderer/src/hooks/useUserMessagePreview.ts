import { useId, useLayoutEffect, useRef, useState } from 'react';

export const USER_MESSAGE_PREVIEW_LINES = 10;

export function useUserMessagePreview(text: string) {
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const [expandedText, setExpandedText] = useState<string>();
  const [overflowing, setOverflowing] = useState(false);
  const expanded = expandedText === text;

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
      if (!Number.isFinite(lineHeight) || lineHeight <= 0) return;
      setOverflowing(element.scrollHeight > Math.ceil(lineHeight * USER_MESSAGE_PREVIEW_LINES));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text]);

  return {
    ref,
    id,
    expanded,
    overflowing,
    toggle: () => setExpandedText(expanded ? undefined : text),
  };
}
