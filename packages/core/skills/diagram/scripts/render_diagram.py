#!/usr/bin/env python3
"""
render_diagram.py - Render Mermaid or PlantUML code to SVG/PNG using mmdc / local cli.
"""
import os
import sys
import subprocess
import argparse

def main():
    parser = argparse.ArgumentParser(description="Render diagram to PNG/SVG.")
    parser.add_argument("input", help="Path to .mmd or .puml file")
    parser.add_argument("--format", choices=["png", "svg"], default="png", help="Output format")
    parser.add_argument("--out_dir", default=os.environ.get("FLEXCREW_OUTPUT_DIR", "."), help="Output directory")
    args = parser.parse_args()

    in_file = os.path.abspath(args.input)
    os.makedirs(args.out_dir, exist_ok=True)
    out_file = os.path.join(args.out_dir, f"diagram.{args.format}")

    if not in_file.lower().endswith((".mmd", ".mermaid")):
        print("[ERROR] This renderer supports Mermaid only; use a separately installed PlantUML engine for .puml", file=sys.stderr)
        return 1

    # Check for mmdc
    try:
        subprocess.run(["mmdc", "-i", in_file, "-o", out_file], check=True, timeout=120, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if not os.path.isfile(out_file) or os.path.getsize(out_file) == 0:
            raise RuntimeError("Renderer produced no diagram")
        print(f"[SUCCESS] Diagram rendered via mmdc: {out_file}")
    except Exception as e:
        print(f"[ERROR] Mermaid rendering failed: {e}", file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
