import { describe, expect, it } from 'vitest';
import type { DesignDocument, DesignElement } from '../../../src/types/design.js';
import { buildAnimationCss, buildMotionCss, buildStateCss, designElementClass, safeCssValue } from '../../../src/services/design/designMotion.js';
import { reachableArtboards, resolveInteraction, resolveStartArtboard, safeExternalUrl, validatePrototype } from '../../../src/services/design/designPrototype.js';
import { validateDesignDocument } from '../../../src/services/design/designValidator.js';

const el = (id: string, over: Partial<DesignElement> = {}): DesignElement => ({
  id, type: 'button', name: id, x: 0, y: 0, width: 100, height: 40, text: id, ...over,
});

const doc = (): DesignDocument => ({
  version: 1,
  name: 'Baby',
  updatedAt: '',
  startArtboardId: 'home',
  artboards: [
    { id: 'home', name: 'Home', width: 390, height: 844, background: '#fff', elements: [
      el('go-feed', { interactions: [{ trigger: 'click', action: 'navigate', targetArtboardId: 'feed' }] }),
    ] },
    { id: 'feed', name: 'Feeding', width: 390, height: 844, background: '#fff', elements: [
      el('back', { interactions: [{ trigger: 'click', action: 'back' }] }),
    ] },
    { id: 'orphan', name: 'Orphan', width: 390, height: 844, background: '#fff', elements: [] },
  ],
});

describe('motion css', () => {
  it('builds keyframes and a class rule for a preset', () => {
    const css = buildAnimationCss(el('Hero card', { animation: { preset: 'slide-up', durationMs: 500, delayMs: 80 } }));
    expect(css).toContain(`@keyframes ${designElementClass('Hero card')}-kf`);
    expect(css).toContain('translate(0px,24px)');
    expect(css).toContain('500ms ease-out 80ms 1 backwards');
  });

  it('loops looping presets and ignores unsafe easing', () => {
    const css = buildAnimationCss(el('a', { animation: { preset: 'pulse', easing: 'url(evil)' } }));
    expect(css).toContain('infinite none');
    expect(css).toContain('ease-out');
    expect(css).not.toContain('evil');
  });

  it('supports custom keyframes and returns nothing without usable frames', () => {
    expect(buildAnimationCss(el('a', { animation: { keyframes: [{ offset: 0, opacity: 0 }, { offset: 100, opacity: 1 }] } }))).toContain('0%{opacity:0}');
    expect(buildAnimationCss(el('a', { animation: {} }))).toBe('');
    expect(buildAnimationCss(el('a'))).toBe('');
  });

  it('builds hover and pressed rules and rejects css injection', () => {
    const css = buildStateCss(el('btn', { hover: { scale: 1.05, fill: '#fff;}body{display:none' }, pressed: { scale: 0.95, fill: '#111' } }));
    expect(css).toContain('.dz-btn:hover{scale:1.05 !important}');
    expect(css).toContain('.dz-btn:active>.dz-content{background:#111 !important}');
    expect(css).not.toContain('display:none');
    expect(safeCssValue('red;color:blue')).toBeUndefined();
    expect(buildMotionCss([el('x', { visible: false, animation: { preset: 'fade-in' } })])).toBe('');
  });
});

describe('prototype flow', () => {
  it('starts on the configured artboard and falls back to the first', () => {
    expect(resolveStartArtboard(doc()).id).toBe('home');
    expect(resolveStartArtboard({ ...doc(), startArtboardId: 'nope' }).id).toBe('home');
  });

  it('navigates, pushing history, and goes back by popping it', () => {
    const d = doc();
    const nav = resolveInteraction(d, 'home', [], { trigger: 'click', action: 'navigate', targetArtboardId: 'feed' });
    expect(nav).toMatchObject({ kind: 'goto', artboardId: 'feed', history: ['home'], transition: 'slide-left' });
    const back = resolveInteraction(d, 'feed', ['home'], { trigger: 'click', action: 'back' });
    expect(back).toMatchObject({ kind: 'goto', artboardId: 'home', history: [], transition: 'slide-right' });
    expect(resolveInteraction(d, 'home', [], { trigger: 'click', action: 'back' }).kind).toBe('none');
    expect(resolveInteraction(d, 'home', [], { trigger: 'click', action: 'navigate', targetArtboardId: 'ghost' }).kind).toBe('none');
  });

  it('only follows http(s) urls', () => {
    expect(safeExternalUrl('https://example.com/a')).toBe('https://example.com/a');
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl('nonsense')).toBeNull();
  });

  it('finds unreachable screens and dangling targets', () => {
    const d = doc();
    expect([...reachableArtboards(d)].sort()).toEqual(['feed', 'home']);
    const issues = validatePrototype(d);
    expect(issues.some((i) => i.artboardId === 'orphan' && i.severity === 'warning')).toBe(true);
    d.artboards[0].elements[0].interactions = [{ trigger: 'click', action: 'navigate', targetArtboardId: 'missing' }];
    expect(validatePrototype(d).some((i) => i.severity === 'error' && i.message.includes('missing'))).toBe(true);
  });

  it('feeds layout, prototype and motion findings into validate_design', () => {
    const messages = validateDesignDocument(doc()).map((i) => i.message).join('\n');
    expect(messages).toContain('cannot be reached');
    expect(messages).toContain('No element has an animation');
  });
});
