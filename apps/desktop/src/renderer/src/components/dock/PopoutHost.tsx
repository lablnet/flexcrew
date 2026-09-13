import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePopoutWindow } from '../../hooks/usePopoutWindow.js';

interface PopoutHostProps {
  title: string;
  /** The window was closed (or could not open). */
  onClosed: () => void;
  children: ReactNode;
}

/** Draws its children in a window of their own. Markup only; `usePopoutWindow` owns the window. */
export function PopoutHost({ title, onClosed, children }: PopoutHostProps) {
  const container = usePopoutWindow(title, onClosed);
  return container ? createPortal(children, container) : null;
}
