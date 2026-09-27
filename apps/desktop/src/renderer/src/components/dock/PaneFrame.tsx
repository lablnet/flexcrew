import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@lablnet/ui';
import { PanelRightOpen } from 'lucide-react';

interface PaneFrameProps {
  /** Shown in the dock beside the chat instead of as a dialog. */
  docked?: boolean;
  label: string;
  dialogClassName: string;
  onClose: () => void;
  children: ReactNode;
}

/** The outside of a pane: a dialog, or a plain region when it is docked beside the chat. */
export function PaneFrame({ docked, label, dialogClassName, onClose, children }: PaneFrameProps) {
  if (docked) return <section aria-label={label} data-docked="true" className="flex h-full min-h-0 flex-col overflow-hidden bg-surface-sidebar text-white">{children}</section>;
  return (
    <Dialog open onOpenChange={next => !next && onClose()}>
      <DialogContent aria-label={label} className={dialogClassName}>{children}</DialogContent>
    </Dialog>
  );
}

export function PaneTitle({ docked, className, children }: { docked?: boolean; className: string; children: ReactNode }) {
  return docked ? <h2 className={className}>{children}</h2> : <DialogTitle className={className}>{children}</DialogTitle>;
}

export function PaneDescription({ docked, className, children }: { docked?: boolean; className: string; children: ReactNode }) {
  return docked ? <p className={className}>{children}</p> : <DialogDescription className={className}>{children}</DialogDescription>;
}

/** "Dock beside chat", offered in the dialog form of a pane. */
export function DockButton({ onDock, className }: { onDock?: () => void; className: string }) {
  if (!onDock) return null;
  return <button type="button" onClick={onDock} aria-label="Dock beside chat" title="Keep this open beside the chat" className={className}><PanelRightOpen size={13} /><span className="pane-header-label">Dock</span></button>;
}
