export interface CommandContext {
  agent: any; // CodingAgent
  ui: any;    // ConsoleUI
  args: string[];
  rawInput: string;
  reloadPlugins?: () => Promise<string>;
  reloadMcp?: () => Promise<string>;
  reloadExtensions?: () => Promise<string>;
}