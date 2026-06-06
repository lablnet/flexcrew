#!/usr/bin/env python3
"""
accept_tracked_changes.py - Accept revisions (<w:ins> and <w:del>) in a DOCX file.
Produces a clean document with all suggested insertions kept and deletions removed.
"""
import os
import sys
import argparse
import zipfile
import re

def accept_changes(input_path, output_path):
    with zipfile.ZipFile(input_path, 'r') as zin, zipfile.ZipFile(output_path, 'w', zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            content = zin.read(item.filename)
            if item.filename == "word/document.xml":
                text = content.decode('utf-8')
                # 1. Remove deleted text entirely: <w:del ...>...</w:del>
                text = re.sub(r'<w:del\b[^>]*>[\s\S]*?</w:del>', '', text)
                # 2. Unwrap inserted text: keep the contents of <w:ins ...>...</w:ins>
                text = re.sub(r'<w:ins\b[^>]*>([\s\S]*?)</w:ins>', r'\1', text)
                content = text.encode('utf-8')
            zout.writestr(item, content)

def main():
    parser = argparse.ArgumentParser(description="Accept tracked changes in a DOCX file.")
    parser.add_argument("input", help="Path to input .docx")
    parser.add_argument("--out", default=None, help="Output .docx file path")
    args = parser.parse_args()

    input_file = os.path.abspath(args.input)
    if not os.path.isfile(input_file):
        sys.stderr.write(f"Error: {args.input} not found\n")
        sys.exit(1)

    output_dir = os.environ.get("FLEXCREW_OUTPUT_DIR", ".")
    out_file = args.out or os.path.join(output_dir, "accepted_" + os.path.basename(input_file))

    accept_changes(input_file, out_file)
    print(f"Accepted all tracked changes successfully. Output: {out_file}")

if __name__ == "__main__":
    main()

