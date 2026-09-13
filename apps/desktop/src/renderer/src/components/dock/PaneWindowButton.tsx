import { AppWindow, PanelRightOpen } from 'lucide-react';

interface PaneWindowButtonProps {
  /** Move this pane to a window of its own (offered while it is in the dock). */
  onPopOut?: () => void;
  /** Move this pane back into the dock (offered while it is in its own window). */
  onDockBack?: () => void;
  label: string;
}

const button = 'grid size-8 cursor-pointer place-items-center rounded-lg text-subtle transition hover:bg-white/[0.08] hover:text-white';

/** The header button that moves a pane between the dock and a window of its own. */
export function PaneWindowButton({ onPopOut, onDockBack, label }: PaneWindowButtonProps) {
  if (onDockBack) return <button type="button" onClick={onDockBack} aria-label={`Dock ${label} back`} title="Put this pane back in the dock" className={button}><PanelRightOpen size={16} /></button>;
  if (onPopOut) return <button type="button" onClick={onPopOut} aria-label={`Pop out ${label}`} title="Open this pane in its own window" className={button}><AppWindow size={16} /></button>;
  return null;
}
