#!/usr/bin/env python3
"""Validate formula caches and report actual Excel errors with cell addresses."""
import argparse
import sys
import posixpath
import zipfile
import xml.etree.ElementTree as ET


def cached_blank_strings(path):
    """Distinguish an explicit string cache <v/> from an uncalculated numeric <v/>."""
    namespace = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
    relationship = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
    blanks = set()
    with zipfile.ZipFile(path) as archive:
        relationships = ET.fromstring(archive.read('xl/_rels/workbook.xml.rels'))
        targets = {item.attrib['Id']: item.attrib['Target'] for item in relationships
                   if item.attrib.get('TargetMode') != 'External'}
        workbook = ET.fromstring(archive.read('xl/workbook.xml'))
        for sheet in workbook.findall(f'{namespace}sheets/{namespace}sheet'):
            target = targets.get(sheet.attrib[relationship])
            if not target:
                continue
            member = posixpath.normpath(target.lstrip('/') if target.startswith('/') else posixpath.join('xl', target))
            if not member.startswith('xl/') or member not in archive.namelist():
                raise ValueError('Invalid worksheet relationship')
            with archive.open(member) as stream:
                for _event, cell in ET.iterparse(stream, events=('end',)):
                    if cell.tag != f'{namespace}c':
                        continue
                    value = cell.find(f'{namespace}v')
                    if cell.get('t') == 'str' and cell.find(f'{namespace}f') is not None and value is not None and not value.text:
                        blanks.add((sheet.attrib['name'], cell.attrib['r']))
                    cell.clear()
    return blanks


def audit_workbook(path, require_cache=False):
    import openpyxl
    formulas = openpyxl.load_workbook(path, data_only=False)
    cached = openpyxl.load_workbook(path, data_only=True)
    errors = []
    blank_results = None
    try:
        for sheet in formulas:
            for row in sheet:
                for cell in row:
                    value = cached[sheet.title][cell.coordinate]
                    location = f"{sheet.title}!{cell.coordinate}"
                    if cell.data_type == "e" or value.data_type == "e":
                        errors.append(f"{location}: {value.value if value.data_type == 'e' else cell.value}")
                    elif require_cache and cell.data_type == "f" and value.value is None:
                        if blank_results is None:
                            blank_results = cached_blank_strings(path)
                        if (sheet.title, cell.coordinate) not in blank_results:
                            errors.append(f"{location}: missing cached result")
    finally:
        formulas.close()
        cached.close()
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input")
    parser.add_argument("--require-cache", action="store_true")
    args = parser.parse_args()
    try:
        errors = audit_workbook(args.input, args.require_cache)
        if errors:
            print("[ERROR] " + "\n".join(errors), file=sys.stderr)
            return 1
        print("[OK] No Excel errors detected" + ("; formula caches checked" if args.require_cache else "; cache completeness not checked"))
    except Exception as error:
        print(f"[ERROR] Workbook audit failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
