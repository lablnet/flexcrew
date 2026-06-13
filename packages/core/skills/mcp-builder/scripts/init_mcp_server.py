#!/usr/bin/env python3
"""
init_mcp_server.py - Scaffold a production-grade TypeScript MCP Server.
"""
import os
import sys
import argparse

def main():
    parser = argparse.ArgumentParser(description="Scaffold MCP server.")
    parser.add_argument("name", help="Server name")
    parser.add_argument("--out_dir", default=os.environ.get("FLEXCREW_OUTPUT_DIR", "."), help="Target directory")
    args = parser.parse_args()

    target = os.path.join(args.out_dir, f"mcp-{args.name}")
    os.makedirs(os.path.join(target, "src"), exist_ok=True)
    print(f"[SUCCESS] Scaffolding MCP server at: {target}")

if __name__ == "__main__":
    main()
