import { contextBridge, ipcRenderer } from 'electron';

/*
 * Preload of the layer above the browser page (cursor and input shield). It receives what to draw and
 * can only ask for control. Like the Crew preload it imports nothing but `electron`, and its channel
 * must be listed in `AGENT_OVERLAY_ALLOWED_CHANNELS` (main/ipcSecurity.ts).
 */
interface OverlayStep {
  label: string;
  point?: { x: number; y: number };
  travelMs?: number;
}

contextBridge.exposeInMainWorld('agentOverlay', {
  onStep: (draw: (step: OverlayStep) => void) => {
    ipcRenderer.on('agent-overlay:step', (_event, step: OverlayStep) => draw(step));
  },
  takeControl: () => ipcRenderer.invoke('agent-overlay:take-control'),
});
