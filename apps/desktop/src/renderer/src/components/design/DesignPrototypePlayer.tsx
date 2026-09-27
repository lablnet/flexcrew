import type { Ref } from 'react';
import { X } from 'lucide-react';

interface DesignPrototypePlayerProps {
  html: string;
  /** Lets the host recognise messages coming from this frame. */
  frameRef: Ref<HTMLIFrameElement>;
  onClose: () => void;
}

/**
 * Full-window prototype player. The HTML is the exported prototype page; it runs in a sandboxed
 * iframe (scripts only, no same-origin access) so design content can never reach the app.
 */
export function DesignPrototypePlayer({ html, frameRef, onClose }: DesignPrototypePlayerProps) {
  return (
    <div data-covers-app className="fixed inset-0 z-50 flex flex-col bg-surface-canvas">
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] px-4 py-2">
        <span className="text-xs font-semibold text-white">Prototype preview</span>
        <button
          type="button"
          onClick={onClose}
          title="Close preview (Esc)"
          className="rounded-lg border-0 bg-transparent p-1.5 text-muted-foreground hover:bg-white/[0.06] hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <iframe ref={frameRef} title="Design prototype" srcDoc={html} sandbox="allow-scripts allow-popups" className="min-h-0 w-full flex-1 border-0" />
    </div>
  );
}
