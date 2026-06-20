import { useEffect, useRef } from 'react';
import { parseSafeSvgElement } from '../../utils/svgSanitize.js';

interface MermaidSvgProps {
  svg: string;
  className?: string;
}

/**
 * Presentational container that mounts sanitized SVG markup into the DOM
 * without using `dangerouslySetInnerHTML`.
 */
export function MermaidSvg({ svg, className }: MermaidSvgProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const svgEl = parseSafeSvgElement(svg, container.ownerDocument);
    if (svgEl) {
      container.replaceChildren(svgEl);
    } else {
      container.replaceChildren();
    }

    return () => {
      container.replaceChildren();
    };
  }, [svg]);

  return <div ref={containerRef} className={className} />;
}
