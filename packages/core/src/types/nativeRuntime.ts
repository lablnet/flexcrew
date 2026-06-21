export interface NativeRuntimeStatus {
  supported: boolean;
  canDownload?: boolean;
  setupHint?: string;
  installed: boolean;
  version?: string;
  state: 'stopped' | 'starting' | 'running' | 'error';
  busy: boolean;
  phase?: string;
  downloaded: number;
  total: number;
  error?: string;
}
