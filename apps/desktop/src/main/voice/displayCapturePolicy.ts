/**
 * Pure origin guard for Electron display-media (screen capture) requests.
 * Permits ONLY FlexCrew's own top-level local renderer—never remote DataHub web pages or subframes.
 */
export function isAllowedDisplayCaptureOrigin(frameUrl: string, isMainFrame: boolean): boolean {
  if (!isMainFrame || !frameUrl) return false;
  return (
    frameUrl.startsWith('file://') ||
    frameUrl.startsWith('http://localhost:') ||
    frameUrl.startsWith('http://127.0.0.1:')
  );
}
