import { z } from 'zod';
import { CoreTool } from '../base.js';
import { DesignCanvasStore } from '../../services/design/designCanvasStore.js';
import { UPDATE_DESIGN_CANVAS_TOOL_DESCRIPTION } from '../../prompts/tools/design/updateCanvas.js';
import type { DesignArtboard, DesignDocument, DesignElement } from '../../types/design.js';
import { checkArtboardLayout, fitTextHeights, formatLayoutProblems, stackChildren } from '../../services/design/designLayout.js';
import { DESIGN_ANIMATION_PRESETS } from '../../services/design/designMotion.js';

const transitionSchema = z.enum(['instant', 'dissolve', 'slide-left', 'slide-right', 'slide-up', 'slide-down']);

const interactionSchema = z.object({
  trigger: z.literal('click').default('click'),
  action: z.enum(['navigate', 'back', 'open-url']),
  targetArtboardId: z.string().optional().describe('navigate: id of the artboard to open'),
  url: z.string().optional().describe('open-url: http(s) link'),
  transition: transitionSchema.optional(),
  durationMs: z.number().optional(),
});

const styleStateSchema = z.object({
  fill: z.string().optional(),
  color: z.string().optional(),
  stroke: z.string().optional(),
  opacity: z.number().optional(),
  scale: z.number().optional().describe('e.g. 1.04 on hover, 0.96 pressed'),
  translateY: z.number().optional().describe('px, negative lifts the element'),
  shadow: z.string().optional(),
});

const animationSchema = z.object({
  preset: z.enum(DESIGN_ANIMATION_PRESETS as unknown as [string, ...string[]]).optional(),
  keyframes: z
    .array(
      z.object({
        offset: z.number().describe('0-100'),
        opacity: z.number().optional(),
        x: z.number().optional(),
        y: z.number().optional(),
        scale: z.number().optional(),
        rotate: z.number().optional(),
      }),
    )
    .optional()
    .describe('Custom keyframes (2+) replace the preset'),
  durationMs: z.number().optional(),
  delayMs: z.number().optional().describe('Stagger entrances: 0, 80, 160 …'),
  easing: z.string().optional(),
  iterations: z.union([z.number(), z.literal('infinite')]).optional(),
});

const elementSchema = z.object({
  id: z.string().describe('Unique element id (reuse to update existing)'),
  type: z.enum([
    'frame', 'group', 'rectangle', 'ellipse', 'text', 'image', 'button', 'card', 'navbar', 'input', 'icon', 'line', 'divider',
  ]),
  name: z.string().optional(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  rotation: z.number().optional(),
  opacity: z.number().optional(),
  fill: z.string().optional(),
  stroke: z.string().optional(),
  strokeWidth: z.number().optional(),
  borderRadius: z.number().optional(),
  text: z.string().optional(),
  fontSize: z.number().optional(),
  fontWeight: z.union([z.number(), z.string()]).optional(),
  fontFamily: z.string().optional(),
  color: z.string().optional(),
  textAlign: z.enum(['left', 'center', 'right']).optional(),
  lineHeight: z.number().optional().describe('Multiplier, default 1.4'),
  letterSpacing: z.number().optional(),
  imageSrc: z.string().optional(),
  shadow: z.string().optional(),
  padding: z.number().optional(),
  zIndex: z.number().optional(),
  parentId: z.string().optional().describe('Parent frame/group id — positions element relative to parent top-left'),
  clipContent: z.boolean().optional().describe('Frame only: clip children to frame bounds (default true)'),
  visible: z.boolean().optional(),
  locked: z.boolean().optional(),
  allowOverlap: z.boolean().optional().describe('Set true only when overlapping siblings is deliberate (badge on avatar, decorative shape)'),
  interactions: z.array(interactionSchema).optional().describe('Click hotspots: navigate to another artboard, go back, or open a URL'),
  hover: styleStateSchema.optional().describe('Look while the pointer hovers (prototype)'),
  pressed: styleStateSchema.optional().describe('Look while pressed (prototype)'),
  animation: animationSchema.optional().describe('Entrance, loop or micro-interaction animation'),
});

const autoLayoutSchema = z.object({
  parent_id: z.string().describe('Frame/group whose direct children are re-flowed'),
  direction: z.enum(['vertical', 'horizontal']).default('vertical'),
  gap: z.number().default(12).describe('Space between children in px'),
  padding: z.number().default(0).describe('Space before the first child in px'),
});

const schema = z.object({
  artboard_id: z.string().optional().describe('Target artboard id; defaults to first artboard'),
  artboard_name: z.string().optional().describe('Rename the target artboard'),
  artboard_width: z.number().optional(),
  artboard_height: z.number().optional(),
  artboard_background: z.string().optional(),
  add_artboard: z.object({
    id: z.string(),
    name: z.string(),
    width: z.number().default(1440),
    height: z.number().default(900),
    background: z.string().default('#0f0f12'),
  }).optional().describe('Add a new artboard'),
  elements: z.array(elementSchema).default([]).describe('Elements to add or update'),
  remove_element_ids: z.array(z.string()).default([]).describe('Element ids to remove'),
  document_name: z.string().optional().describe('Rename the design document'),
  remove_artboard_ids: z.array(z.string()).default([]).describe('Artboard ids to delete (e.g. a leftover empty one)'),
  start_artboard_id: z.string().optional().describe('Artboard the prototype starts on (defaults to the first)'),
  auto_layout: z.array(autoLayoutSchema).default([]).describe('Re-flow children of frames into evenly spaced stacks using real text heights (guarantees no overlap)'),
});

/** The blank artboard a new document starts with (see createEmptyDesignDocument) or a placeholder the agent parked. */
function isPlaceholderArtboard(a: DesignArtboard): boolean {
  return a.elements.length === 0 && (/^artboard-\d+$/.test(a.id) || /^(artboard \d+|_?unused.*)$/i.test(a.name.trim()));
}

/**
 * Applies explicit artboard removals and drops the untouched starter artboard once real screens
 * exist, so designs do not end with an empty "Artboard 1" next to the actual screens.
 */
function pruneArtboards(doc: DesignDocument, keepId: string, removeIds: string[]): { doc: DesignDocument; removed: string[] } {
  const explicit = new Set(removeIds);
  const hasContent = doc.artboards.some((a) => a.elements.length > 0);
  const removed: string[] = [];
  const kept = doc.artboards.filter((a) => {
    const drop = a.id !== keepId && (explicit.has(a.id) || (hasContent && isPlaceholderArtboard(a)));
    if (drop) removed.push(a.name);
    return !drop;
  });
  if (kept.length === 0) return { doc, removed: [] };
  const startArtboardId = kept.some((a) => a.id === doc.startArtboardId) ? doc.startArtboardId : undefined;
  return { doc: { ...doc, artboards: kept, startArtboardId }, removed };
}

export class UpdateDesignCanvasTool extends CoreTool<typeof schema> {
  name = 'update_design_canvas';
  description = UPDATE_DESIGN_CANVAS_TOOL_DESCRIPTION;
  schema = schema;

  async _call(args: z.infer<typeof schema>): Promise<string> {
    let doc = DesignCanvasStore.load();

    if (args.document_name) {
      doc = { ...doc, name: args.document_name };
    }

    if (args.add_artboard) {
      doc = {
        ...doc,
        artboards: [
          ...doc.artboards,
          { ...args.add_artboard, elements: [] },
        ],
      };
    }

    // A newly added artboard is the natural target of the same call; otherwise default to the first.
    const artboard = DesignCanvasStore.getArtboard(doc, args.artboard_id ?? args.add_artboard?.id);
    const updatedArtboards = doc.artboards.map((a) => {
      if (a.id !== artboard.id) return a;
      return {
        ...a,
        name: args.artboard_name ?? a.name,
        width: args.artboard_width ?? a.width,
        height: args.artboard_height ?? a.height,
        background: args.artboard_background ?? a.background,
      };
    });

    doc = { ...doc, artboards: updatedArtboards };
    if (args.start_artboard_id) {
      doc = { ...doc, startArtboardId: args.start_artboard_id };
    }
    doc = DesignCanvasStore.upsertElements(doc, artboard.id, args.elements as DesignElement[], args.remove_element_ids);

    // Make stored heights match the rendered text, then apply requested auto-layouts.
    const target = DesignCanvasStore.getArtboard(doc, artboard.id);
    const fitted = fitTextHeights(target.elements);
    let elements = fitted.elements;
    for (const layout of args.auto_layout) {
      elements = stackChildren(elements, layout.parent_id, {
        direction: layout.direction,
        gap: layout.gap,
        padding: layout.padding,
      });
    }
    doc = { ...doc, artboards: doc.artboards.map((a): DesignArtboard => (a.id === artboard.id ? { ...a, elements } : a)) };
    const pruned = pruneArtboards(doc, artboard.id, args.remove_artboard_ids);
    doc = pruned.doc;
    DesignCanvasStore.save(doc);

    const ab = DesignCanvasStore.getArtboard(doc, artboard.id);
    const notes = [`[OK] Canvas updated — "${doc.name}" / artboard "${ab.name}" now has ${ab.elements.length} element(s).`];
    if (fitted.adjusted.length) {
      notes.push(`Grew ${fitted.adjusted.length} text box(es) to fit their wrapped text: ${fitted.adjusted.join(', ')}. Re-check spacing below them.`);
    }
    if (pruned.removed.length) {
      notes.push(`Removed empty artboard(s): ${pruned.removed.join(', ')}.`);
    }
    notes.push(formatLayoutProblems(ab.name, checkArtboardLayout(ab)));
    return notes.join('\n');
  }
}