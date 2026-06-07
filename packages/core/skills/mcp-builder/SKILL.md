---
name: mcp-builder
description: Scaffold, author, test, and package Model Context Protocol (MCP) servers in TypeScript and Python using stdio and SSE transports. Use when building custom MCP tools, integrating internal APIs into agent tools, structuring JSON-RPC protocols, or writing MCP eval suites.
agents: [coding]
runtime: node
allowed-tools: [read_file, write_file, edit_file, text_search, run_skill_script]
---

# Model Context Protocol (MCP) Server Builder Skill

This skill guides the scaffolding, engineering, validation, and packaging of production-ready Model Context Protocol (MCP) servers in TypeScript and Python.

---

## 1. Architectural Checklist & Standards

1. **Transport Protocols**:
   - **`stdio`**: Standard input/output for local desktop agents and CLI environments. Must never print stray `console.log` statements to stdout (logs must route exclusively to `stderr`).
   - **`sse` / HTTP**: Server-Sent Events with HTTP POST for remote microservice tools and multi-tenant agent bridges.
2. **Schema & Validation**:
   - Every tool must define an explicit JSON Schema (`inputSchema`) using Zod (TypeScript) or Pydantic (Python).
   - All input parameters must have descriptive docstrings explaining their format and constraints.
3. **Defensive Error Handling**:
   - When a tool encounters an error, return an MCP result with `isError: true` and an informative message instead of throwing an unhandled exception that crashes the JSON-RPC stdio daemon.
4. **Content Blocks**:
   - Support both `text` and `image` (base64 PNG/JPEG) content blocks in tool responses.

---

## 2. Illustrative TypeScript MCP Tool Server

This excerpt requires a real database adapter and input validation; it is not a complete runnable server. Verify APIs against the installed SDK before implementation.

```typescript
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

const server = new Server(
  { name: "flexcrew-custom-tools", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "fetch_customer_metric",
      description: "Query real-time billing metrics for a given customer UUID.",
      inputSchema: {
        type: "object",
        properties: {
          customerId: { type: "string", description: "Customer UUID" },
          metric: { type: "string", enum: ["mrr", "churn_risk", "seats"] }
        },
        required: ["customerId", "metric"]
      }
    }
  ]
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name === "fetch_customer_metric") {
    const { customerId, metric } = request.params.arguments as any;
    try {
      const data = await queryCustomerDatabase(customerId, metric);
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    } catch (err: any) {
      return { isError: true, content: [{ type: "text", text: `Query failed: ${err.message}` }] };
    }
  }
  throw new Error(`Tool not found: ${request.params.name}`);
});

const transport = new StdioServerTransport();
await server.connect(transport);
```

---

## 3. Package Structure
- `tasks/server_scaffolding.md`: Step-by-step setup and packaging guide.
- `scripts/init_mcp_server.py`: CLI scaffold generator for new MCP projects.
- Inspect the installed MCP SDK types and official protocol documentation when choosing transports or validating protocol details; this package does not bundle the protocol specification.
