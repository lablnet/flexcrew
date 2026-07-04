/**
 * Animation and interaction-state CSS for designs.
 *
 * One source of truth shared by the canvas preview and the HTML prototype export: both give each
 * element the class from `designElementClass(id)` and include the CSS built here. Positioning uses
 * left/top and rotation uses the individual `rotate` property, so `transform`-based keyframes and
 * hover `scale`/`translate` never fight with layout.
 */
import type {
  DesignAnimation,
  DesignAnimationPreset,
  DesignElement,
  DesignKeyframe,
  DesignStyleState,
} from '../../types/design.js';

const DEFAULT_DURATION_MS = 600;
const MAX_DURATION_MS = 20_000;
const MAX_KEYFRAMES = 12;
const SAFE_EASING = /^(linear|ease|ease-in|ease-out|ease-in-out|cubic-bezier\([\d.,\s-]+\)|steps\(\d+\))$/;

/** Presets that loop by default; every other preset plays once on entrance. */
const LOOPING = new Set<DesignAnimationPreset>(['pulse', 'float', 'bounce', 'spin', 'wiggle']);

export const DESIGN_ANIMATION_PRESETS: readonly DesignAnimationPreset[] = [
  'fade-in',
  'slide-up',
  'slide-down',
  'slide-left',
  'slide-right',
  'scale-in',
  'pop',
  'pulse',
  'float',
  'bounce',
  'spin',
  'wiggle',
];

const PRESET_KEYFRAMES: Record<DesignAnimationPreset, DesignKeyframe[]> = {
  'fade-in': [{ offset: 0, opacity: 0 }, { offset: 100, opacity: 1 }],
  'slide-up': [{ offset: 0, opacity: 0, y: 24 }, { offset: 100, opacity: 1, y: 0 }],
  'slide-down': [{ offset: 0, opacity: 0, y: -24 }, { offset: 100, opacity: 1, y: 0 }],
  'slide-left': [{ offset: 0, opacity: 0, x: 24 }, { offset: 100, opacity: 1, x: 0 }],
  'slide-right': [{ offset: 0, opacity: 0, x: -24 }, { offset: 100, opacity: 1, x: 0 }],
  'scale-in': [{ offset: 0, opacity: 0, scale: 0.9 }, { offset: 100, opacity: 1, scale: 1 }],
  pop: [
    { offset: 0, opacity: 0, scale: 0.8 },
    { offset: 70, opacity: 1, scale: 1.08 },
    { offset: 100, opacity: 1, scale: 1 },
  ],
  pulse: [{ offset: 0, scale: 1 }, { offset: 50, scale: 1.06 }, { offset: 100, scale: 1 }],
  float: [{ offset: 0, y: 0 }, { offset: 50, y: -8 }, { offset: 100, y: 0 }],
  bounce: [
    { offset: 0, y: 0 },
    { offset: 30, y: -14 },
    { offset: 50, y: 0 },
    { offset: 70, y: -6 },
    { offset: 100, y: 0 },
  ],
  spin: [{ offset: 0, rotate: 0 }, { offset: 100, rotate: 360 }],
  wiggle: [
    { offset: 0, rotate: 0 },
    { offset: 25, rotate: -4 },
    { offset: 75, rotate: 4 },
    { offset: 100, rotate: 0 },
  ],
};

/** Class on an element's wrapper, safe to use in CSS selectors for any agent-supplied id. */
export function designElementClass(id: string): string {
  return `dz-${id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

/** Keyframes an animation plays: custom ones when there are at least two, otherwise the preset's. */
export function resolveKeyframes(animation: DesignAnimation): DesignKeyframe[] {
  const custom = (animation.keyframes ?? []).slice(0, MAX_KEYFRAMES);
  if (custom.length >= 2) return [...custom].sort((a, b) => a.offset - b.offset);
  return animation.preset ? PRESET_KEYFRAMES[animation.preset] ?? [] : [];
}

function frameCss(frame: DesignKeyframe): string {
  const parts: string[] = [];
  const transforms: string[] = [];
  if (frame.opacity !== undefined) parts.push(`opacity:${num(frame.opacity, 1, 0, 1)}`);
  if (frame.x !== undefined || frame.y !== undefined) {
    transforms.push(`translate(${num(frame.x, 0, -2000, 2000)}px,${num(frame.y, 0, -2000, 2000)}px)`);
  }
  if (frame.scale !== undefined) transforms.push(`scale(${num(frame.scale, 1, 0, 10)})`);
  if (frame.rotate !== undefined) transforms.push(`rotate(${num(frame.rotate, 0, -3600, 3600)}deg)`);
  if (transforms.length) parts.push(`transform:${transforms.join(' ')}`);
  return `${num(frame.offset, 0, 0, 100)}%{${parts.join(';')}}`;
}

/** True when the animation plays forever (so it should not be held with an end fill). */
export function isLoopingAnimation(animation: DesignAnimation): boolean {
  if (animation.iterations === 'infinite') return true;
  if (typeof animation.iterations === 'number') return false;
  return animation.preset ? LOOPING.has(animation.preset) : false;
}

/** CSS for one element's animation, or '' when it has none. */
export function buildAnimationCss(el: DesignElement): string {
  const animation = el.animation;
  if (!animation) return '';
  const frames = resolveKeyframes(animation);
  if (frames.length < 2) return '';
  const cls = designElementClass(el.id);
  const name = `${cls}-kf`;
  const duration = num(animation.durationMs, DEFAULT_DURATION_MS, 50, MAX_DURATION_MS);
  const delay = num(animation.delayMs, 0, 0, MAX_DURATION_MS);
  const easing = animation.easing && SAFE_EASING.test(animation.easing) ? animation.easing : 'ease-out';
  const looping = isLoopingAnimation(animation);
  const iterations = looping ? 'infinite' : String(Math.round(num(animation.iterations, 1, 1, 100)));
  // `backwards` keeps the first frame during the delay but releases the element afterwards, so hover styles still apply.
  const fill = looping ? 'none' : 'backwards';
  return (
    `@keyframes ${name}{${frames.map(frameCss).join('')}}` +
    `.${cls}{animation:${name} ${duration}ms ${easing} ${delay}ms ${iterations} ${fill}}`
  );
}

/** Drops anything that could break out of a CSS declaration. */
export function safeCssValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (/[;{}<>\\]|url\(|expression\(|@import/i.test(value)) return undefined;
  return value.trim();
}

function stateDeclarations(state: DesignStyleState): { wrapper: string[]; content: string[] } {
  const wrapper: string[] = [];
  const content: string[] = [];
  if (state.opacity !== undefined) wrapper.push(`opacity:${num(state.opacity, 1, 0, 1)} !important`);
  if (state.scale !== undefined) wrapper.push(`scale:${num(state.scale, 1, 0, 5)} !important`);
  if (state.translateY !== undefined) wrapper.push(`translate:0 ${num(state.translateY, 0, -200, 200)}px !important`);
  const fill = safeCssValue(state.fill);
  const color = safeCssValue(state.color);
  const stroke = safeCssValue(state.stroke);
  const shadow = safeCssValue(state.shadow);
  if (fill) content.push(`background:${fill} !important`);
  if (color) content.push(`color:${color} !important`);
  if (stroke) content.push(`border-color:${stroke} !important`);
  if (shadow) content.push(`box-shadow:${shadow} !important`);
  return { wrapper, content };
}

/** CSS for one element's hover and pressed states. Pressed wins over hover (declared later). */
export function buildStateCss(el: DesignElement): string {
  if (!el.hover && !el.pressed) return '';
  const cls = designElementClass(el.id);
  const rules = [`.${cls}{transition:scale 140ms ease,translate 140ms ease,opacity 140ms ease}`, `.${cls}>.dz-content{transition:background 140ms ease,color 140ms ease,box-shadow 140ms ease,border-color 140ms ease}`];
  const add = (selector: string, state: DesignStyleState | undefined) => {
    if (!state) return;
    const { wrapper, content } = stateDeclarations(state);
    if (wrapper.length) rules.push(`${selector}{${wrapper.join(';')}}`);
    if (content.length) rules.push(`${selector}>.dz-content{${content.join(';')}}`);
  };
  add(`.${cls}:hover`, el.hover);
  add(`.${cls}:active`, el.pressed);
  return rules.join('');
}

/** All motion and state CSS for a set of elements. */
export function buildMotionCss(elements: DesignElement[]): string {
  return elements
    .filter((el) => el.visible !== false)
    .map((el) => buildAnimationCss(el) + buildStateCss(el))
    .join('');
}

/** Counts used to judge whether a design is interactive and animated enough. */
export function summarizeMotion(elements: DesignElement[]): { animated: number; interactive: number; states: number } {
  return {
    animated: elements.filter((e) => !!e.animation).length,
    interactive: elements.filter((e) => (e.interactions?.length ?? 0) > 0).length,
    states: elements.filter((e) => !!e.hover || !!e.pressed).length,
  };
}
