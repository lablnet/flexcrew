#!/usr/bin/env python3
"""
extract_pdf.py - Extract structured text and tables from PDF documents into JSON/CSV.
"""
import os
import sys
import json
import argparse

def main():
    parser = argparse.ArgumentParser(description="Extract text and tables from PDF.")
    parser.add_argument("input", help="Path to .pdf")
    parser.add_argument("--tables", action="store_true", help="Extract tables as CSV/JSON")
    args = parser.parse_args()

    input_file = os.path.abspath(args.input)
    if not os.path.isfile(input_file):
        sys.stderr.write(f"Error: {args.input} not found\n")
        sys.exit(1)

    try:
        import pdfplumber
        with pdfplumber.open(input_file) as pdf:
            pages = []
            for i, page in enumerate(pdf.pages):
                text = page.extract_text() or ""
                tables = page.extract_tables() if args.tables else []
                pages.append({
                    "page": i + 1,
                    "text": text,
                    "tables": tables
                })
            print(json.dumps({"total_pages": len(pdf.pages), "pages": pages}, indent=2))
    except ImportError:
        if args.tables:
            sys.stderr.write("Table extraction requires pdfplumber in the VM.\n")
            sys.exit(1)
        # Fallback to pypdf
        try:
            from pypdf import PdfReader
            reader = PdfReader(input_file)
            pages = [{"page": i+1, "text": page.extract_text() or ""} for i, page in enumerate(reader.pages)]
            print(json.dumps({"total_pages": len(reader.pages), "pages": pages}, indent=2))
        except Exception as e:
            sys.stderr.write(f"Extraction failed: {e}\n")
            sys.exit(1)

if __name__ == "__main__":
    main()
