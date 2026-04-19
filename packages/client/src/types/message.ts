export type FileChangeAction = 'Edit' | 'Add' | 'Delete';

export interface ParsedFileChange {
  filePath: string;
  action: FileChangeAction;
  diffBody: string;
  hasDiffStructure: boolean;
}

export interface ParsedMessageContent {
  thoughts: string;
  text: string;
}