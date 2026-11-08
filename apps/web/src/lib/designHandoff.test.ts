import { describe, expect, it } from 'vitest';
import { designHandoffMessage } from './designHandoff.js';
import type { DesignNode } from './types.js';

const node = (over: Partial<DesignNode> = {}): DesignNode => ({ id: 'n1', name: 'Box', kind: 'button', x: 1, y: 2, width: 100, height: 40, fill: '#fff', textColor: '#000', label: 'Go', radius: 4, ...over });

describe('designHandoffMessage', () => {
  it('carries the layers and the prototype', () => {
    const text = designHandoffMessage('Landing', [node({ link: 'f', animation: 'fade' })]);
    expect(text).toContain('"label": "Go"');
    expect(text).toContain('"animation": "fade"');
    expect(text).toContain('<!doctype html>');
    expect(text).toContain('Landing');
  });
  it('uses fences longer than backticks inside labels', () => {
    const text = designHandoffMessage('T', [node({ label: '```evil```' })]);
    expect(text).toContain('````json');
  });
  it('is cut when very large', () => {
    const many = Array.from({ length: 500 }, (_, i) => node({ id: `n${i}`, label: 'x'.repeat(800) }));
    expect(designHandoffMessage('Big', many)).toContain('design cut');
  });
});
