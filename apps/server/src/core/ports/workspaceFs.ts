export interface WorkspaceFileInfo {
  /** Path relative to the workspace root, using `/`. */
  path: string;
  size: number;
  modifiedAt: string;
}

/** Durable per-workspace file storage (S3 in production). Paths are validated by callers via `safeRelativePath`. */
export interface WorkspaceFs {
  list(workspaceKey: string): Promise<WorkspaceFileInfo[]>;
  read(workspaceKey: string, path: string): Promise<Buffer | null>;
  write(workspaceKey: string, path: string, data: Buffer): Promise<void>;
  remove(workspaceKey: string, path: string): Promise<void>;
  /** Deletes every object of a workspace (workspace deletion). */
  removeAll(workspaceKey: string): Promise<void>;
  /** Resolves when the store is reachable (readiness probe). */
  ping(): Promise<void>;
}
