#!/usr/bin/env python3
"""
comments_strip.py - Remove reviewer comments from a Word document for clean finalization.
"""
import os
import sys
import argparse
import zipfile
import re

def main():
    parser = argparse.ArgumentParser(description="Strip reviewer comments from .docx file.")
    parser.add_argument("input", help="Path to input .docx")
    parser.add_argument("--out", default=None, help="Output .docx file path")
    args = parser.parse_args()

    input_file = os.path.abspath(args.input)
    if not os.path.isfile(input_file):
        sys.stderr.write(f"Error: input file {args.input} not found\n")
        sys.exit(1)

    output_dir = os.environ.get("FLEXCREW_OUTPUT_DIR", ".")
    out_file = args.out or os.path.join(output_dir, "clean_" + os.path.basename(input_file))

    # .docx is a zip package. Comments exist in word/comments.xml and references in word/document.xml
    with zipfile.ZipFile(input_file, 'r') as zin, zipfile.ZipFile(out_file, 'w', zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            content = zin.read(item.filename)
            if item.filename == "word/document.xml":
                # Remove commentReference and commentRange tags
                text = content.decode('utf-8')
                text = re.sub(r'<w:commentRangeStart[^>]*/>', '', text)
                text = re.sub(r'<w:commentRangeEnd[^>]*/>', '', text)
                text = re.sub(r'<w:commentReference[^>]*/>', '', text)
                text = re.sub(r'<w:r>\s*<w:rPr>.*?</w:rPr>\s*<w:commentReference[^>]*/>\s*</w:r>', '', text)
                content = text.encode('utf-8')
            elif item.filename in ["word/comments.xml", "word/commentsExtended.xml"]:
                continue
            zout.writestr(item, content)

    print(f"Stripped comments successfully. Wrote clean deliverable to: {out_file}")

if __name__ == "__main__":
    main()

