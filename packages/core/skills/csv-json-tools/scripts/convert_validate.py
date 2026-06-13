#!/usr/bin/env python3
"""
convert_validate.py - Convert between CSV and JSON while validating UTF-8 and formatting consistency.
"""
import os
import sys
import csv
import json
import argparse

def main():
    parser = argparse.ArgumentParser(description="CSV/JSON Converter & Validator.")
    parser.add_argument("input", help="Input file path")
    parser.add_argument("--to", choices=["csv", "json"], required=True, help="Target format")
    parser.add_argument("--out", default=None, help="Output file path")
    args = parser.parse_args()

    in_path = os.path.abspath(args.input)
    if not os.path.exists(in_path):
        sys.stderr.write(f"File not found: {in_path}\n")
        sys.exit(1)

    out_path = args.out or os.path.join(os.environ.get("FLEXCREW_OUTPUT_DIR", "."), os.path.splitext(os.path.basename(in_path))[0] + f".{args.to}")

    if in_path.endswith(".csv") and args.to == "json":
        with open(in_path, "r", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            data = list(reader)
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
        print(f"[SUCCESS] Converted {len(data)} rows from CSV to JSON: {out_path}")

    elif (in_path.endswith(".json") or in_path.endswith(".jsonl")) and args.to == "csv":
        with open(in_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, list) or len(data) == 0:
            sys.stderr.write("Error: JSON must be non-empty list of objects.\n")
            sys.exit(1)
        headers = list(data[0].keys())
        with open(out_path, "w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=headers)
            writer.writeheader()
            writer.writerows(data)
        print(f"[SUCCESS] Converted {len(data)} objects from JSON to CSV: {out_path}")

if __name__ == "__main__":
    main()
