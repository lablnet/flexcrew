#!/usr/bin/env python3
"""
redact_docx.py - Redact sensitive text (emails, phones) from .docx XML safely.
"""
import os
import sys
import argparse
import zipfile
import re

EMAIL_REGEX = r'[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+'
PHONE_REGEX = r'\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}'

def redact_file(input_path, output_path, redact_emails, redact_phones):
    with zipfile.ZipFile(input_path, 'r') as zin, zipfile.ZipFile(output_path, 'w', zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            content = zin.read(item.filename)
            if item.filename in ["word/document.xml", "word/header1.xml", "word/footer1.xml"]:
                text = content.decode('utf-8')
                if redact_emails:
                    text = re.sub(EMAIL_REGEX, '[REDACTED EMAIL]', text)
                if redact_phones:
                    text = re.sub(PHONE_REGEX, '[REDACTED PHONE]', text)
                content = text.encode('utf-8')
            zout.writestr(item, content)

def main():
    parser = argparse.ArgumentParser(description="Redact PII from Word document.")
    parser.add_argument("input", help="Input .docx")
    parser.add_argument("output", nargs="?", default=None, help="Output .docx")
    parser.add_argument("--emails", action="store_true", help="Redact emails")
    parser.add_argument("--phones", action="store_true", help="Redact phone numbers")
    args = parser.parse_args()

    input_file = os.path.abspath(args.input)
    if not os.path.isfile(input_file):
        sys.stderr.write(f"Error: {args.input} not found\n")
        sys.exit(1)

    out_file = args.output or os.path.join(os.environ.get("FLEXCREW_OUTPUT_DIR", "."), "redacted_" + os.path.basename(input_file))
    redact_file(input_file, out_file, args.emails, args.phones)
    print(f"Redaction complete. Output file written to: {out_file}")

if __name__ == "__main__":
    main()

