import type { MessageContent } from '@langchain/core/messages';

export type DesktopFocusMode = 'auto' | 'background' | 'foreground';
export type DesktopControlAdapterMode = 'auto' | 'unified' | 'native';
export type DesktopPlatform = 'darwin' | 'win32' | 'linux';

export interface DesktopBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesktopDisplayInfo {
  id: string;
  name: string;
  isPrimary: boolean;
  logicalBounds: DesktopBounds;
  physicalSize: { width: number; height: number };
  scaleFactor: number;
}

export interface DesktopWindowInfo {
  windowId: string;
  pid: number;
  appName: string;
  appId: string;
  title: string;
  bounds: DesktopBounds;
  displayId: string;
  isFocused: boolean;
  isMinimized: boolean;
}

export interface DesktopPermissionStatus {
  platform: DesktopPlatform;
  displayServer?: 'x11' | 'wayland' | 'quartz' | 'win32';
  screenRecording: 'granted' | 'denied' | 'not_determined' | 'unsupported';
  accessibility: 'granted' | 'denied' | 'not_determined' | 'unsupported';
  inputMonitoring?: 'granted' | 'denied' | 'not_determined' | 'unsupported';
  portalTokenPresent?: boolean;
  elevatedWarning?: boolean;
  details?: string;
}

export interface DesktopCaptureResult {
  kind: 'desktop_screenshot';
  screenshot_id: string;
  mimeType: 'image/png';
  dataUrl: string;
  imageWidth: number;
  imageHeight: number;
  logicalBounds: DesktopBounds;
  scaleFactor: number;
  /** What the picture shows: a display, one window, a region, or every window of one app (menus included). */
  targetType: 'display' | 'window' | 'region' | 'app';
  displayId?: string;
  window?: DesktopWindowInfo;
  capturedAt: number;
}

export interface AccessibilityNode {
  refId: string;
  role: string;
  title?: string;
  description?: string;
  valuePreview?: string;
  bounds?: DesktopBounds;
  enabled: boolean;
  focused: boolean;
  isSecure?: boolean;
  actions: string[];
}

export interface AccessibilityTreeResult {
  pid: number;
  appName: string;
  appId: string;
  windowId?: string;
  rootTitle?: string;
  truncated: boolean;
  nodes: AccessibilityNode[];
}

export interface DesktopObserveRequest {
  action: 'list_displays' | 'list_windows' | 'capture' | 'zoom';
  /** Left out for a named app, the service picks: every window of the app where the platform can, else its front window. */
  target?: 'display' | 'window' | 'region';
  displayId?: string;
  windowId?: string;
  /** The app's process; with `appName`, the capture is refused if another app now holds it. */
  pid?: number;
  appName?: string;
  region?: DesktopBounds;
  includeMinimized?: boolean;
  includeCursor?: boolean;
}

export interface DesktopAccessibilityRequest {
  action: 'inspect_tree' | 'ax_action';
  pid?: number;
  windowId?: string;
  appName?: string;
  maxDepth?: number;
  maxNodes?: number;
  filterRole?: string;
  refId?: string;
  axAction?: 'press' | 'set_value' | 'focus' | 'scroll';
  value?: string;
}

export interface DesktopActRequest {
  action:
    | 'click'
    | 'double_click'
    | 'triple_click'
    | 'right_click'
    | 'middle_click'
    | 'mouse_move'
    | 'mouse_down'
    | 'mouse_up'
    | 'mouse_drag'
    | 'scroll'
    | 'type_text'
    | 'press_key'
    | 'hold_key'
    | 'wait'
    | 'focus_app';
  screenshot_id?: string;
  x?: number;
  y?: number;
  end_x?: number;
  end_y?: number;
  delta_x?: number;
  delta_y?: number;
  text?: string;
  key?: string;
  modifiers?: Array<'Control' | 'Alt' | 'Shift' | 'Meta'>;
  duration_ms?: number;
  pid?: number;
  windowId?: string;
  appName?: string;
  focusMode?: DesktopFocusMode;
  restoreFocus?: boolean;
}

export interface DesktopActResult {
  kind: 'desktop_action_result';
  ok: boolean;
  appliedMode: 'ax' | 'background' | 'foreground' | 'wait';
  message: string;
  targetApp?: { pid: number; appName: string; appId: string; windowId?: string };
  screenshot?: DesktopCaptureResult;
}

export interface DesktopControlState {
  active: boolean;
  paused: boolean;
  pauseReason?: 'manual' | 'interrupted' | 'emergency_stop' | 'secure_field' | 'error';
  controllingApp?: string;
  sessionName?: string;
}

export interface DesktopControlBridge {
  isAvailable(): Promise<boolean>;
  getPermissions(): Promise<DesktopPermissionStatus>;
  requestPermissions(kinds: Array<'screen' | 'accessibility'>): Promise<DesktopPermissionStatus>;
  observe(sessionName: string, req: DesktopObserveRequest, signal?: AbortSignal): Promise<DesktopDisplayInfo[] | DesktopWindowInfo[] | DesktopCaptureResult>;
  accessibility(sessionName: string, req: DesktopAccessibilityRequest, signal?: AbortSignal): Promise<AccessibilityTreeResult | DesktopActResult>;
  act(sessionName: string, req: DesktopActRequest, signal?: AbortSignal): Promise<DesktopActResult>;
  /** `screenshot_id` is used only when it is a screenshot `sessionName` took. */
  resolveTargetApp(req: { pid?: number; windowId?: string; appName?: string; screenshot_id?: string; sessionName?: string }): Promise<{ pid: number; appName: string; appId: string; title?: string } | null>;
  pause(sessionName: string, reason: DesktopControlState['pauseReason']): Promise<void>;
  resume(sessionName: string): Promise<void>;
  stop(sessionName: string): Promise<void>;
  getState(sessionName?: string): DesktopControlState;
}

export type DesktopToolOutput = MessageContent;
