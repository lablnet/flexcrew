#!/usr/bin/env python3
"""
render_xlsx.py - Render Excel sheets into high-resolution PNG previews for visual inspection.
"""
import os
import sys
import subprocess
import argparse

def main():
    parser = argparse.ArgumentParser(description="Render XLSX sheets to visual preview images.")
    parser.add_argument("input", help="Path to input .xlsx")
    parser.add_argument("--out_dir", default=os.environ.get("FLEXCREW_OUTPUT_DIR", "."), help="Output directory")
    args = parser.parse_args()

    input_file = os.path.abspath(args.input)
    if not os.path.isfile(input_file):
        sys.stderr.write(f"Error: {args.input} not found\n")
        sys.exit(1)

    os.makedirs(args.out_dir, exist_ok=True)
    pdf_path = os.path.join(args.out_dir, "preview.pdf")

    # Step 1: Convert to PDF
    try:
        subprocess.run(
            ["libreoffice", "--headless", "--convert-to", "pdf", "--outdir", args.out_dir, input_file],
            check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE
        )
    except Exception as e:
        print(f"[WARN] LibreOffice conversion failed: {e}")
        return

    # Step 2: Render PDF pages to PNG using pdftoppm if available
    try:
        subprocess.run(
            ["pdftoppm", "-png", "-r", "150", pdf_path, os.path.join(args.out_dir, "sheet_page")],
            check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE
        )
        print(f"[SUCCESS] Rendered sheet preview images in {args.out_dir}")
    except Exception:
        print(f"[INFO] Generated PDF preview at {pdf_path}")

if __name__ == "__main__":
    main()
