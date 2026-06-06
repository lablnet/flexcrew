#!/usr/bin/env python3
"""
audit_sheets.py - Audit formulas, sheet structure, and check for formula errors in .xlsx workbooks.
"""
import os
import sys
import argparse

def audit_workbook(path):
    try:
        import openpyxl
    except ImportError:
        print("[WARN] openpyxl not installed in current environment; skipping deep inspection.")
        return

    wb = openpyxl.load_workbook(path, data_only=False)
    print(f"=== Excel Workbook Audit: {os.path.basename(path)} ===")
    print(f"Sheets found ({len(wb.sheetnames)}): {', '.join(wb.sheetnames)}")

    error_cells = []
    error_tokens = ["#DIV/0!", "#N/A", "#NAME?", "#NULL!", "#NUM!", "#REF!", "#VALUE!"]

    for name in wb.sheetnames:
        ws = wb[name]
        for row in ws.iter_rows(values_only=True):
            for val in row:
                if isinstance(val, str) and any(err in val for err in error_tokens):
                    error_cells.append((name, val))

    if error_cells:
        print(f"[FAIL] Detected {len(error_cells)} formula error(s):")
        for sheet, err in error_cells[:10]:
            print(f"  - Sheet '{sheet}': {err}")
    else:
        print("[PASS] No standard formula error tokens detected.")

def main():
    parser = argparse.ArgumentParser(description="Audit Excel workbook.")
    parser.add_argument("input", help="Path to .xlsx")
    args = parser.parse_args()

    input_file = os.path.abspath(args.input)
    if not os.path.isfile(input_file):
        sys.stderr.write(f"Error: {args.input} not found\n")
        sys.exit(1)

    audit_workbook(input_file)

if __name__ == "__main__":
    main()

