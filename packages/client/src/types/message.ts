export type FileChangeAction = 'Edit' | 'Add' | 'Delete';

export interface ParsedFileChange {
  filePath: string;
  action: FileChangeAction;
  diffBody: string;
  hasDiffStructure: boolean;
  /** The saved machine the file is on, for a change made with the server tools; absent for a local file. */
  machine?: string;
}

export interface ParsedMessageContent {
  thoughts: string;
  text: string;
}