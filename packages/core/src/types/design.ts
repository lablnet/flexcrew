/**
 * Design canvas document types for the Design agent.
 */

export type DesignElementType =
  | 'frame'
  | 'group'
  | 'rectangle'
  | 'ellipse'
  | 'text'
  | 'image'
  | 'button'
  | 'card'
  | 'navbar'
  | 'input'
  | 'icon'
  | 'line'
  | 'divider';

export interface DesignElement {
  id: string;
  type: DesignElementType;
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  opacity?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  borderRadius?: number;
  text?: string;
  fontSize?: number;
  fontWeight?: number | string;
  fontFamily?: string;
  color?: string;
  textAlign?: 'left' | 'center' | 'right';
  lineHeight?: number;
  letterSpacing?: number;
  imageSrc?: string;
  shadow?: string;
  padding?: number;
  zIndex?: number;
  /** Parent frame/group id — children are positioned relative to parent top-left. */
  parentId?: string;
  /** Frame only: clip children to bounds (default true for frames). */
  clipContent?: boolean;
  /** Layer visibility — hidden layers are not rendered. */
  visible?: boolean;
  /** Locked layers cannot be moved or edited on canvas. */
  locked?: boolean;
  /** Declares that overlapping siblings is intentional (badge on an avatar, decorative blob). Skips the overlap check. */
  allowOverlap?: boolean;
  /** Prototype hotspots: what happens when the element is clicked/tapped in a prototype. */
  interactions?: DesignInteraction[];
  /** Style applied while the pointer hovers the element in a prototype. */
  hover?: DesignStyleState;
  /** Style applied while the element is pressed in a prototype. */
  pressed?: DesignStyleState;
  /** Entrance / looping / micro-interaction animation. */
  animation?: DesignAnimation;
}

export type DesignTransition = 'instant' | 'dissolve' | 'slide-left' | 'slide-right' | 'slide-up' | 'slide-down';

/** Click hotspot. `navigate` goes to another artboard, `back` returns to the previous one. */
export interface DesignInteraction {
  trigger: 'click';
  action: 'navigate' | 'back' | 'open-url';
  targetArtboardId?: string;
  url?: string;
  transition?: DesignTransition;
  durationMs?: number;
}

/** Visual overrides for hover / pressed. Only listed properties change. */
export interface DesignStyleState {
  fill?: string;
  color?: string;
  stroke?: string;
  opacity?: number;
  /** Uniform scale factor, e.g. 1.04 on hover or 0.96 pressed. */
  scale?: number;
  translateY?: number;
  shadow?: string;
}

export type DesignAnimationPreset =
  | 'fade-in'
  | 'slide-up'
  | 'slide-down'
  | 'slide-left'
  | 'slide-right'
  | 'scale-in'
  | 'pop'
  | 'pulse'
  | 'float'
  | 'bounce'
  | 'spin'
  | 'wiggle';

/** One custom keyframe; `offset` is 0..100 (percent). */
export interface DesignKeyframe {
  offset: number;
  opacity?: number;
  x?: number;
  y?: number;
  scale?: number;
  rotate?: number;
}

export interface DesignAnimation {
  /** Built-in motion. Ignored when `keyframes` has two or more entries. */
  preset?: DesignAnimationPreset;
  keyframes?: DesignKeyframe[];
  durationMs?: number;
  delayMs?: number;
  easing?: string;
  /** Number of plays, or 'infinite'. Defaults to 1 for entrances and 'infinite' for loops. */
  iterations?: number | 'infinite';
}

export interface DesignCanvasPatch {
  artboardId?: string;
  elements?: DesignElement[];
  removeElementIds?: string[];
}

export interface DesignArtboard {
  id: string;
  name: string;
  width: number;
  height: number;
  background: string;
  elements: DesignElement[];
}

export interface DesignDocument {
  version: 1;
  name: string;
  updatedAt: string;
  artboards: DesignArtboard[];
  /** Artboard a prototype starts on; defaults to the first one. */
  startArtboardId?: string;
}

export type DesignExportFormat = 'fig' | 'xd' | 'svg' | 'html';

export function createEmptyDesignDocument(name = 'Untitled'): DesignDocument {
  const artboardId = `artboard-${Date.now()}`;
  return {
    version: 1,
    name,
    updatedAt: new Date().toISOString(),
    artboards: [
      {
        id: artboardId,
        name: 'Artboard 1',
        width: 1440,
        height: 900,
        background: '#0f0f12',
        elements: [],
      },
    ],
  };
}