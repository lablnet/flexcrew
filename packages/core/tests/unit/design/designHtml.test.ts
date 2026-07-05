import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import type { DesignDocument } from '../../../src/types/design.js';
import { buildPrototypeHtml } from '../../../src/services/design/designHtml.js';
import { exportDesignDocument } from '../../../src/services/design/designExport.js';
import { renderConversationMarkdown, writeDesignHandoff } from '../../../src/services/design/designHandoff.js';

const doc: DesignDocument = {
  version: 1,
  name: 'Baby <App>',
  updatedAt: '',
  startArtboardId: 'home',
  artboards: [
    { id: 'home', name: 'Home', width: 390, height: 844, background: '#fff', elements: [
      { id: 'page', type: 'frame', name: 'Page', x: 0, y: 0, width: 390, height: 844, fill: '#fff' },
      { id: 'title', type: 'text', name: 'Title', parentId: 'page', x: 16, y: 16, width: 358, height: 30, text: '<b>Hi</b> "there"', fontSize: 22, animation: { preset: 'fade-in' } },
      { id: 'cta', type: 'button', name: 'CTA', parentId: 'page', x: 16, y: 80, width: 200, height: 48, text: 'Feeding',
        hover: { scale: 1.04 }, interactions: [{ trigger: 'click', action: 'navigate', targetArtboardId: 'feed', transition: 'slide-left' }] },
      { id: 'evil', type: 'image', name: 'x', x: 0, y: 200, width: 10, height: 10, imageSrc: 'javascript:alert(1)' },
    ] },
    { id: 'feed', name: 'Feeding', width: 390, height: 844, background: '#fff', elements: [
      { id: 'back', type: 'button', name: 'Back', x: 16, y: 16, width: 80, height: 40, text: 'Back', interactions: [{ trigger: 'click', action: 'back' }] },
    ] },
  ],
};

describe('buildPrototypeHtml', () => {
  const html = buildPrototypeHtml(doc);

  it('renders one screen per artboard with the start screen active', () => {
    expect(html.match(/class="dz-screen/g)).toHaveLength(2);
    expect(html).toContain('class="dz-screen active" data-screen="home"');
  });

  it('encodes hotspots, states and animations', () => {
    expect(html).toContain('data-act="navigate" data-target="feed" data-trans="slide-left"');
    expect(html).toContain('data-act="back"');
    expect(html).toContain('.dz-cta:hover{scale:1.04 !important}');
    expect(html).toContain('@keyframes dz-title-kf');
  });

  it('escapes text, document name and refuses unsafe image sources', () => {
    expect(html).toContain('&lt;b&gt;Hi&lt;/b&gt;');
    expect(html).toContain('<title>Baby &lt;App&gt; — prototype</title>');
    expect(html).not.toContain('javascript:alert');
  });

  it('is exported through the html format', async () => {
    const buf = await exportDesignDocument(doc, 'html');
    expect(buf.toString('utf-8')).toContain('<!doctype html>');
  });

  it('refuses an empty document', () => {
    expect(() => buildPrototypeHtml({ ...doc, artboards: [] })).toThrow();
  });
});

describe('design handoff', () => {
  it('writes the package, a short message and the files to attach', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-'));
    const pkg = writeDesignHandoff(
      { doc, sessionName: 'design-2026-11-21-17-35', transcript: [{ role: 'user', text: 'Baby tracker app' }, { role: 'assistant', text: 'Built it' }] },
      root,
    );
    for (const f of [pkg.designJson, pkg.prototypeHtml, pkg.conversation, pkg.brief]) expect(fs.existsSync(f)).toBe(true);
    expect(pkg.attachments).toEqual([pkg.brief, pkg.designJson, pkg.conversation, pkg.prototypeHtml]);
    expect(JSON.parse(fs.readFileSync(pkg.designJson, 'utf-8')).name).toBe('Baby <App>');
    expect(fs.readFileSync(pkg.conversation, 'utf-8')).toContain('Baby tracker app');
    // The visible message stays one short paragraph; the instructions live in the attached brief.
    expect(pkg.message.length).toBeLessThan(300);
    expect(pkg.message).not.toContain('.flexcrew');
    const brief = fs.readFileSync(pkg.brief, 'utf-8');
    expect(brief).toContain('ask_multiple_choice');
    expect(brief).toContain('React, Vue, Angular, Svelte');
    expect(brief).toContain('What the user asked for');
    expect(brief).toContain('Baby tracker app');
  });

  it('summarises the conversation without a model', async () => {
    const { summarizeConversation } = await import('../../../src/services/design/designHandoff.js');
    const md = summarizeConversation([
      { role: 'user', text: 'Make a login screen' },
      { role: 'assistant', text: 'Done v1' },
      { role: 'user', text: 'Add a profile page ' + 'x'.repeat(600) },
      { role: 'assistant', text: 'Final notes here' },
    ]);
    expect(md).toContain('1. Make a login screen');
    expect(md).toContain('2. Add a profile page');
    expect(md).toContain('…');
    expect(md).toContain('Final notes here');
    expect(md).not.toContain('Done v1');
  });

  it('rejects an empty design', () => {
    expect(() => writeDesignHandoff({ doc: { ...doc, artboards: [] }, sessionName: 's', transcript: [] }, os.tmpdir())).toThrow(/no screens/);
  });

  it('keeps the first message and the latest turns of a long conversation', () => {
    const msgs = Array.from({ length: 50 }, (_, i) => ({ role: 'user' as const, text: `message-${i} ${'x'.repeat(100)}` }));
    const md = renderConversationMarkdown(msgs, 1000);
    expect(md).toContain('message-0');
    expect(md).toContain('message-49');
    expect(md).not.toContain('message-20 ');
    expect(md).toContain('earlier message(s) omitted');
  });
});

describe('font fallback', () => {
  it('always ends the stack with a generic family', async () => {
    const { withFontFallback } = await import('../../../src/services/design/designFonts.js');
    expect(withFontFallback('SF Pro Display')).toBe('SF Pro Display, system-ui, sans-serif');
    expect(withFontFallback('Inter, sans-serif')).toBe('Inter, sans-serif');
    expect(withFontFallback(undefined)).toContain('sans-serif');
  });
});
