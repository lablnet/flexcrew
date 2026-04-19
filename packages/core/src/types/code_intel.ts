export interface TextMatch {
  path: string;
  line: number;
  content: string;
}

export interface DiagnosticEntry {
  file?: string;
  line?: number;
  column?: number;
  severity: string;
  message: string;
}