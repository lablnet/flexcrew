# MCP Builder Playbook: Building Fast Model Context Protocol Servers

Guides scaffolding, implementing, and testing Model Context Protocol (MCP) servers using TypeScript or Python.

## Architectural Checklist
1. **Transport**: Support `stdio` for local agent processes and `sse` for remote microservices.
2. **Tool Definition**:
   - Provide explicit JSON schema with strict types and descriptions for every parameter.
   - Return clean text / image content blocks.
3. **Error Handling**:
   - Catch runtime exceptions and format as MCP `isError: true` responses rather than crashing the stdio process.

## MCP Server Scaffolding & Packaging Workflow
1. Initialize package: `pnpm init` with `@modelcontextprotocol/sdk`.
2. Define tool schemas using Zod for strict type safety.
3. Configure `stdio` server transport with process signal listeners (`SIGINT`, `SIGTERM`).
4. Build and link locally: `pnpm build && pnpm link --global`.
