import { Command } from 'commander';
import { registerConnectorCommands } from './connectors.js';

export function registerMcpCommands(program: Command): void {
  // Alias `flexcrew mcp` to connector commands with the name 'mcp'
  registerConnectorCommands(program, 'mcp');
}
