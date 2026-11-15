import { describe, expect, it } from 'vitest';
import { buildDiagramSvg, layoutDiagram, parseMermaidPreview } from './diagramLayout.js';

describe('diagram layout', () => {
  it('parses nodes, edges and labels', () => {
    const g = parseMermaidPreview('flowchart LR\n  A["Start"] --> B["Finish"]');
    expect(g.nodes).toEqual([{ id: 'A', label: 'Start' }, { id: 'B', label: 'Finish' }]);
    expect(g.edges).toHaveLength(1);
  });
  it('lays nodes out on a 3-column grid', () => {
    const g = parseMermaidPreview('A --> B\nB --> C\nC --> D');
    const l = layoutDiagram(g);
    expect(l.positions.get('D')).toEqual({ x: 40, y: 136 });
    expect(l.width).toBe(740);
  });
  it('escapes &, <, > and quotes in labels and the title', () => {
    const g = { nodes: [{ id: 'a', label: 'A & B <x> "q"' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b', label: 'x & <y>' }] };
    const svg = buildDiagramSvg('T "1" & <2>', g);
    expect(svg).toContain('A &amp; B &lt;x&gt; &quot;q&quot;');
    expect(svg).toContain('x &amp; &lt;y&gt;');
    expect(svg).toContain('aria-label="T &quot;1&quot; &amp; &lt;2&gt;"');
    expect(svg).not.toMatch(/&(?!amp;|lt;|gt;|quot;|#39;)/);
    expect(svg).not.toContain('<y>');
  });
});
