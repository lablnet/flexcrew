#!/usr/bin/env python3
"""
render_pdf.py - Render PDF pages into PNG raster images for visual verification in chat.
"""
import os
import sys
import subprocess
import argparse

def main():
    parser = argparse.ArgumentParser(description="Render PDF to PNG previews.")
    parser.add_argument("input", help="Path to .pdf")
    parser.add_argument("--out_dir", default=os.environ.get("FLEXCREW_OUTPUT_DIR", "."), help="Output directory")
    args = parser.parse_args()

    input_file = os.path.abspath(args.input)
    if not os.path.isfile(input_file):
        sys.stderr.write(f"Error: {args.input} not found\n")
        sys.exit(1)

    os.makedirs(args.out_dir, exist_ok=True)
    out_prefix = os.path.join(args.out_dir, "page")

    try:
        subprocess.run(["pdftoppm", "-png", "-r", "150", input_file, out_prefix], check=True)
        print(f"[SUCCESS] Rendered PNG pages in {args.out_dir}")
    except Exception:
        # Try python pypdfium2 / fitz if available
        try:
            import fitz
            doc = fitz.open(input_file)
            for i, page in enumerate(doc):
                pix = page.get_pixmap(dpi=150)
                pix.save(f"{out_prefix}-{i+1}.png")
            print(f"[SUCCESS] Rendered {len(doc)} pages using PyMuPDF in {args.out_dir}")
        except Exception as e:
            print(f"[WARN] Rendering failed: {e}")

if __name__ == "__main__":
    main()
