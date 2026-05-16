/// <reference lib="dom" />

/** Values accepted by the fixed browser DOM protocol; no executable code is supplied. */
export interface DomLocator {
  ref?: string;
  snapshot_id?: string;
  type?: string;
  value?: string;
}

export interface DomArguments {
  includeOffscreen?: boolean;
  expectedInput?: {
    type: string;
    x?: number;
    y?: number;
    key?: string;
  };
  locator?: DomLocator;
  id?: string;
  enabled?: boolean;
  pixels?: number;
  x?: number;
  y?: number;
  value?: string;
  dataType?: string;
  attribute?: string;
}

export interface DomJournalEvent {
  manual?: boolean;
  action?: 'click' | 'input';
  object_type?: 'css';
  object?: string;
  value?: string;
  wait?: number;
}

export interface DomState {
  refs: Map<string, Node>;
  snapshot: string;
  events: DomJournalEvent[];
  recording: boolean;
}

export interface DomSelectors {
  selector(element: Element): string;
  sensitive(element: unknown): boolean;
  query(locator?: DomLocator): Node[];
  visible(node: Node): node is Element;
}

export interface DomRecording {
  pending(): boolean;
  clearExpected(): void;
  expect(input: NonNullable<DomArguments['expectedInput']>): void;
  drain(): DomJournalEvent[];
  setEnabled(enabled: boolean): void;
}

export interface DomRuntime extends DomState {
  run(action: string, argument?: DomArguments): unknown;
}

export type DomWorld = typeof globalThis & { __datahub?: DomRuntime };
