import { useEffect, useRef } from 'react';
import { Camera, Check, Paperclip, Folder, FolderOpen, Plus, Telescope } from 'lucide-react';
import { cn } from '@lablnet/ui';
import { RESEARCH_COPY } from '../../../lib/research.js';

interface AddAttachmentMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddFiles: () => void;
  onAddDirectory?: () => void;
  /** Opens the screenshot picker; the item is hidden without it. */
  onScreenshot?: () => void;
  onSetWorkspace?: () => void;
  showDirectory?: boolean;
  showSetWorkspace?: boolean;
  setWorkspaceLabel?: string;
  /** The Research switch, for chats that can research; the item is hidden without it. */
  research?: { on: boolean; onToggle: () => void };
  className?: string;
  buttonClassName?: string;
}

export function AddAttachmentMenu({
  open,
  onOpenChange,
  onAddFiles,
  onAddDirectory,
  onScreenshot,
  onSetWorkspace,
  showDirectory = false,
  showSetWorkspace = false,
  setWorkspaceLabel = 'Set workspace directory',
  research,
  className,
  buttonClassName,
}: AddAttachmentMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onOpenChange(false);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [open, onOpenChange]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        onAddFiles();
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onAddFiles, onOpenChange]);

  return (
    <div ref={menuRef} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        className={cn(
          'h-8 w-8 rounded-full bg-white/[0.03] hover:bg-white/[0.08] flex items-center justify-center border-0 text-subtle hover:text-white cursor-pointer transition',
          buttonClassName,
        )}
        title="Add attachment"
      >
        <Plus className="h-4 w-4" />
      </button>

      {open && (
        <div className="absolute bottom-10 left-0 bg-surface-menu border border-white/[0.08] rounded-xl shadow-xl p-1.5 w-56 z-30 flex flex-col">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onOpenChange(false);
              onAddFiles();
            }}
            className="flex items-center justify-between text-left px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Add files or photos</span>
            </div>
            <span className="text-2xs text-muted-foreground opacity-60">⌘U</span>
          </button>

          {onScreenshot && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onOpenChange(false);
                onScreenshot();
              }}
              className="flex items-center gap-2 text-left px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Take a screenshot</span>
            </button>
          )}

          {showSetWorkspace && onSetWorkspace && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onOpenChange(false);
                onSetWorkspace();
              }}
              className="flex items-center gap-2 text-left px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
            >
              <FolderOpen className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{setWorkspaceLabel}</span>
            </button>
          )}

          {research && (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={research.on}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onOpenChange(false);
                research.onToggle();
              }}
              title={RESEARCH_COPY.menuHint}
              className="flex items-center justify-between gap-2 text-left px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Telescope className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{RESEARCH_COPY.menuItem}</span>
              </span>
              {research.on && <Check className="h-3.5 w-3.5 shrink-0 text-brand-lighter" aria-hidden="true" />}
            </button>
          )}

          {showDirectory && onAddDirectory && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onOpenChange(false);
                onAddDirectory();
              }}
              className="flex items-center gap-2 text-left px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
            >
              <Folder className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Attach directory for context</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}