import { X } from 'lucide-react';
import type { DesignCanvasPatch, DesignElement } from '@agentbuild/core/types/design.js';
import { layerLabel } from '../../lib/designLayers.js';

interface DesignInspectorProps {
  element: DesignElement | null;
  artboardId: string;
  onPatch: (patch: DesignCanvasPatch) => void;
  onClose: () => void;
}

function numField(label: string, value: number, onChange: (v: number) => void) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[9px] uppercase tracking-wider text-muted-foreground/70">{label}</span>
      <input
        type="number"
        value={Math.round(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full bg-[#1c1c1f] border border-white/[0.08] rounded-md px-2 py-1 text-[11px] text-white outline-none focus:border-[#6366f1]/50"
      />
    </label>
  );
}

function textField(label: string, value: string, onChange: (v: string) => void) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[9px] uppercase tracking-wider text-muted-foreground/70">{label}</span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-[#1c1c1f] border border-white/[0.08] rounded-md px-2 py-1 text-[11px] text-white outline-none focus:border-[#6366f1]/50"
      />
    </label>
  );
}

export function DesignInspector({ element, artboardId, onPatch, onClose }: DesignInspectorProps) {
  if (!element) {
    return null;
  }

  const patch = (updates: Partial<DesignElement>) => {
    onPatch({ artboardId, elements: [{ ...element, ...updates }] });
  };

  const isTextLike = element.type === 'text' || element.text != null;

  return (
    <div className="shrink-0 w-56 min-h-0 flex flex-col border-l border-white/[0.06] bg-[#0f0f12]">
      <div className="shrink-0 flex items-start justify-between gap-2 px-3 py-2.5 border-b border-white/[0.06]">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white m-0 truncate">{layerLabel(element)}</p>
          <p className="text-[10px] text-muted-foreground m-0 mt-0.5 capitalize">{element.type}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close inspector"
          className="shrink-0 p-0.5 rounded hover:bg-white/[0.08] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent mt-0.5"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 p-3 space-y-3">
        {textField('Name', element.name ?? '', (name) => patch({ name }))}

        <div className="grid grid-cols-2 gap-2">
          {numField('X', element.x, (x) => patch({ x }))}
          {numField('Y', element.y, (y) => patch({ y }))}
          {numField('W', element.width, (width) => patch({ width }))}
          {numField('H', element.height, (height) => patch({ height }))}
        </div>

        {textField('Fill', element.fill ?? '', (fill) => patch({ fill }))}
        {textField('Stroke', element.stroke ?? '', (stroke) => patch({ stroke }))}

        {numField('Opacity', (element.opacity ?? 1) * 100, (v) => patch({ opacity: v / 100 }))}
        {numField('Radius', element.borderRadius ?? 0, (borderRadius) => patch({ borderRadius }))}

        {isTextLike && (
          <>
            {textField('Text', element.text ?? '', (text) => patch({ text }))}
            {numField('Font size', element.fontSize ?? 16, (fontSize) => patch({ fontSize }))}
            {textField('Color', element.color ?? '#f4f4f5', (color) => patch({ color }))}
          </>
        )}
      </div>
    </div>
  );
}