import { useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Trash2,
  ArrowUp,
  ArrowDown,
  Type,
  Square,
  Circle,
  Image,
  MousePointer2,
  Frame,
  Group,
} from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { DesignCanvasPatch, DesignElement } from '@agentbuild/core/types/design.js';
import { layerLabel, moveLayerZIndex, sortLayersTopFirst } from '../../lib/designLayers.js';

interface DesignLayersPanelProps {
  elements: DesignElement[];
  artboardId: string;
  selectedId: string | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelect: (id: string | null) => void;
  onPatch: (patch: DesignCanvasPatch) => void;
}

function layerIcon(type: DesignElement['type']) {
  switch (type) {
    case 'frame': return <Frame className="h-3 w-3 text-[#818cf8]" />;
    case 'group': return <Group className="h-3 w-3 text-[#a78bfa]" />;
    case 'text': return <Type className="h-3 w-3" />;
    case 'ellipse': return <Circle className="h-3 w-3" />;
    case 'image': return <Image className="h-3 w-3" />;
    default: return <Square className="h-3 w-3" />;
  }
}

function LayerRow({
  el,
  elements,
  depth,
  selectedId,
  renamingId,
  renameValue,
  renameRef,
  artboardId,
  onSelect,
  onPatch,
  onStartRename,
  onCommitRename,
  onSetRenameValue,
}: {
  el: DesignElement;
  elements: DesignElement[];
  depth: number;
  selectedId: string | null;
  renamingId: string | null;
  renameValue: string;
  renameRef: React.RefObject<HTMLInputElement | null>;
  artboardId: string;
  onSelect: (id: string | null) => void;
  onPatch: (patch: DesignCanvasPatch) => void;
  onStartRename: (el: DesignElement) => void;
  onCommitRename: (id: string) => void;
  onSetRenameValue: (v: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const selected = el.id === selectedId;
  const hidden = el.visible === false;
  const locked = el.locked === true;
  const isContainer = el.type === 'frame' || el.type === 'group';
  const children = isContainer
    ? elements.filter((c) => c.parentId === el.id).sort((a, b) => (b.zIndex ?? 0) - (a.zIndex ?? 0))
    : [];

  const patchElement = (updated: DesignElement) => onPatch({ artboardId, elements: [updated] });

  return (
    <>
      <li className="list-none px-1.5">
        <div
          className={cn(
            'group flex items-center gap-1 rounded-lg py-1 transition',
            selected ? 'bg-[#6366f1]/20 ring-1 ring-[#6366f1]/40' : 'hover:bg-white/[0.04]',
            hidden && 'opacity-50',
          )}
          style={{ paddingLeft: `${6 + depth * 12}px` }}
        >
          {isContainer ? (
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="shrink-0 p-0 border-0 bg-transparent cursor-pointer text-muted-foreground hover:text-white"
            >
              {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            </button>
          ) : (
            <span className="w-3 shrink-0" />
          )}

          <button
            type="button"
            onClick={() => onSelect(selected ? null : el.id)}
            className="flex flex-1 items-center gap-1.5 min-w-0 text-left border-0 cursor-pointer bg-transparent p-0"
          >
            <span className="shrink-0 text-muted-foreground">{layerIcon(el.type)}</span>
            {renamingId === el.id ? (
              <input
                ref={renamingId === el.id ? renameRef : undefined}
                value={renameValue}
                onChange={(e) => onSetRenameValue(e.target.value)}
                onBlur={() => onCommitRename(el.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onCommitRename(el.id);
                  if (e.key === 'Escape') onCommitRename(el.id);
                }}
                onClick={(e) => e.stopPropagation()}
                className="flex-1 min-w-0 bg-[#1c1c1f] border border-[#6366f1]/50 rounded px-1 py-0.5 text-[10px] text-white outline-none"
              />
            ) : (
              <span
                className="flex-1 truncate text-[10px] text-[#d1d1d6]"
                onDoubleClick={(e) => { e.stopPropagation(); onStartRename(el); }}
              >
                {layerLabel(el)}
              </span>
            )}
          </button>

          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0 pr-1">
            <button
              type="button"
              title={hidden ? 'Show' : 'Hide'}
              onClick={() => patchElement({ ...el, visible: hidden })}
              className="p-0.5 rounded hover:bg-white/[0.08] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
            >
              {hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            </button>
            <button
              type="button"
              title={locked ? 'Unlock' : 'Lock'}
              onClick={() => patchElement({ ...el, locked: !locked })}
              className="p-0.5 rounded hover:bg-white/[0.08] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
            >
              {locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            </button>
          </div>
        </div>

        {selected && (
          <div className="flex items-center gap-0.5 px-2 py-1">
            <button type="button" title="Bring forward" onClick={() => onPatch({ artboardId, elements: moveLayerZIndex(elements, el.id, 'up') })} className="p-1 rounded hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent">
              <ArrowUp className="h-3 w-3" />
            </button>
            <button type="button" title="Send backward" onClick={() => onPatch({ artboardId, elements: moveLayerZIndex(elements, el.id, 'down') })} className="p-1 rounded hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent">
              <ArrowDown className="h-3 w-3" />
            </button>
            <button type="button" title="Delete" onClick={() => { onPatch({ artboardId, removeElementIds: [el.id] }); onSelect(null); }} className="p-1 rounded hover:bg-red-500/20 text-muted-foreground hover:text-red-400 border-0 cursor-pointer bg-transparent ml-auto">
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        )}
      </li>
      {isContainer && expanded && children.map((child) => (
        <LayerRow
          key={child.id}
          el={child}
          elements={elements}
          depth={depth + 1}
          selectedId={selectedId}
          renamingId={renamingId}
          renameValue={renameValue}
          renameRef={renameRef}
          artboardId={artboardId}
          onSelect={onSelect}
          onPatch={onPatch}
          onStartRename={onStartRename}
          onCommitRename={onCommitRename}
          onSetRenameValue={onSetRenameValue}
        />
      ))}
    </>
  );
}

export function DesignLayersPanel({
  elements,
  artboardId,
  selectedId,
  collapsed,
  onToggleCollapse,
  onSelect,
  onPatch,
}: DesignLayersPanelProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const renameRef = useRef<HTMLInputElement>(null);
  const layers = sortLayersTopFirst(elements).filter((el) => !el.parentId);

  useEffect(() => {
    if (renamingId && renameRef.current) {
      renameRef.current.focus();
      renameRef.current.select();
    }
  }, [renamingId]);

  const startRename = (el: DesignElement) => {
    setRenamingId(el.id);
    setRenameValue(layerLabel(el));
  };

  const commitRename = (id: string) => {
    const el = elements.find((e) => e.id === id);
    if (!el) {
      setRenamingId(null);
      return;
    }
    const name = renameValue.trim();
    if (name && name !== layerLabel(el)) {
      onPatch({ artboardId, elements: [{ ...el, name }] });
    }
    setRenamingId(null);
  };

  if (collapsed) {
    return (
      <div className="shrink-0 flex flex-col items-center py-3 px-1 border-r border-white/[0.06] bg-[#0f0f12] w-10">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Show layers"
          className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="shrink-0 flex flex-col w-52 min-h-0 border-r border-white/[0.06] bg-[#0f0f12]">
      <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="flex items-center gap-1.5 text-xs font-semibold text-white border-0 cursor-pointer bg-transparent p-0 hover:text-[#a5b4fc] transition"
        >
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          Layers
        </button>
        <span className="text-[10px] text-muted-foreground tabular-nums">{layers.length}</span>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 py-1">
        {layers.length === 0 ? (
          <p className="px-3 py-6 text-center text-[10px] text-muted-foreground/50">
            No layers yet
          </p>
        ) : (
          <ul className="p-0 m-0 space-y-0.5">
            {layers.map((el) => (
              <LayerRow
                key={el.id}
                el={el}
                elements={elements}
                depth={0}
                selectedId={selectedId}
                renamingId={renamingId}
                renameValue={renameValue}
                renameRef={renameRef}
                artboardId={artboardId}
                onSelect={onSelect}
                onPatch={onPatch}
                onStartRename={startRename}
                onCommitRename={commitRename}
                onSetRenameValue={setRenameValue}
              />
            ))}
          </ul>
        )}
      </div>

      <div className="shrink-0 px-3 py-2 border-t border-white/[0.06] text-[9px] text-muted-foreground/60 flex items-center gap-1">
        <MousePointer2 className="h-3 w-3" />
        Double-click to rename
      </div>
    </div>
  );
}