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
}

export type DesignExportFormat = 'fig' | 'xd' | 'svg';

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