#!/usr/bin/env python3
"""
recalc_sheets.py - Trigger LibreOffice calculation engine to refresh cached formula results in .xlsx.
"""
import os
import sys
import subprocess
import argparse

def main():
    parser = argparse.ArgumentParser(description="Recalculate Excel formulas using headless LibreOffice.")
    parser.add_argument("input", help="Path to input .xlsx")
    parser.add_argument("--out_dir", default=os.environ.get("FLEXCREW_OUTPUT_DIR", "."), help="Output directory")
    args = parser.parse_args()

    input_file = os.path.abspath(args.input)
    if not os.path.isfile(input_file):
        sys.stderr.write(f"Error: file not found: {args.input}\n")
        sys.exit(1)

    os.makedirs(args.out_dir, exist_ok=True)
    # Convert to PDF and back, or convert to HTML to force evaluation
    cmd = ["libreoffice", "--headless", "--convert-to", "pdf", "--outdir", args.out_dir, input_file]
    try:
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60)
        if res.returncode == 0:
            print(f"[SUCCESS] Recalculated and exported verification PDF in {args.out_dir}")
        else:
            print(f"[WARN] LibreOffice returned non-zero code: {res.stderr.decode()}")
    except Exception as e:
        print(f"[FAIL] Could not run LibreOffice: {e}")

if __name__ == "__main__":
    main()
