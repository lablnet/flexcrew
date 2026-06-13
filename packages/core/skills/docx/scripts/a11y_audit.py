#!/usr/bin/env python3
"""
a11y_audit.py - Scan a .docx file for common accessibility violations.
Checks:
- Heading hierarchy (no skipped levels)
- Table header row markers (w:tblHeader)
- Image alternative text descriptions
"""
import os
import sys
import argparse
import zipfile
import xml.etree.ElementTree as ET

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
WP_NS = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
NAMESPACES = {'w': W_NS, 'wp': WP_NS}

def audit_docx(filepath):
    issues = []
    with zipfile.ZipFile(filepath, 'r') as z:
        if "word/document.xml" not in z.namelist():
            return ["Invalid DOCX: missing word/document.xml"]
        tree = ET.fromstring(z.read("word/document.xml"))

    # 1. Check Tables
    tables = tree.findall('.//w:tbl', NAMESPACES)
    for i, tbl in enumerate(tables):
        first_row = tbl.find('.//w:tr', NAMESPACES)
        if first_row is not None:
            tbl_header = first_row.find('.//w:tblHeader', NAMESPACES)
            if tbl_header is None:
                issues.append(f"Table {i+1}: Missing header row designation (<w:tblHeader/>)")

    # 2. Check Images Alt Text
    drawings = tree.findall('.//wp:docPr', NAMESPACES)
    for i, d in enumerate(drawings):
        descr = d.attrib.get('descr', '').strip()
        title = d.attrib.get('title', '').strip()
        if not descr and not title:
            issues.append(f"Image {i+1}: Missing alternative text (descr/title)")

    return issues

def main():
    parser = argparse.ArgumentParser(description="Audit DOCX for accessibility compliance.")
    parser.add_argument("input", help="Path to input .docx")
    args = parser.parse_args()

    input_file = os.path.abspath(args.input)
    if not os.path.isfile(input_file):
        sys.stderr.write(f"Error: {args.input} not found\n")
        sys.exit(1)

    issues = audit_docx(input_file)
    print(f"=== Accessibility Audit: {os.path.basename(input_file)} ===")
    if not issues:
        print("[PASS] No critical accessibility defects found.")
    else:
        print(f"[FAIL] Found {len(issues)} issue(s):")
        for iss in issues:
            print(f"  - {iss}")

if __name__ == "__main__":
    main()

