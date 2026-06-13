#!/usr/bin/env python3
"""
Create a beautifully styled Microsoft Word (.docx) document.
Supports python-docx if installed, and seamlessly falls back to Python's
built-in standard library OpenXML engine with zero external dependencies.
"""

import argparse
import os
import re
import sys
import zipfile
import xml.sax.saxutils

# Check for python-docx
try:
    from docx import Document
    from docx.shared import Inches, Pt, RGBColor
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.enum.table import WD_TABLE_ALIGNMENT
    from docx.oxml import OxmlElement, parse_xml
    from docx.oxml.ns import nsdecls, qn
    HAS_DOCX_LIB = True
except ImportError:
    HAS_DOCX_LIB = False


def xml_escape(text: str) -> str:
    """Escape XML characters for OpenXML text elements."""
    return xml.sax.saxutils.escape(str(text))


# ---------------------------------------------------------------------------
# Fallback: Zero-Dependency Pure Python OpenXML Generator (Standard Library)
# ---------------------------------------------------------------------------

def build_docx_native(title: str, subtitle: str, content: str, out_path: str, author: str = ""):
    """Build a professional .docx file using Python's standard library zipfile."""
    content_types_xml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>"""

    rels_xml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""

    doc_rels_xml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>"""

    styles_xml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="22"/>
        <w:color w:val="1F2937"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:after="120" w:line="276" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:pPr><w:spacing w:before="280" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="36"/><w:color w:val="0F172A"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:pPr><w:spacing w:before="240" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="28"/><w:color w:val="1E293B"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:pPr><w:spacing w:before="200" w:after="60"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="24"/><w:color w:val="334155"/></w:rPr>
  </w:style>
</w:styles>"""

    body_xml_parts = []

    # Title
    if title:
        body_xml_parts.append(
            f'<w:p><w:pPr><w:spacing w:before="0" w:after="80"/></w:pPr>'
            f'<w:r><w:rPr><w:b/><w:sz w:val="48"/><w:color w:val="0F172A"/></w:rPr>'
            f'<w:t>{xml_escape(title)}</w:t></w:r></w:p>'
        )

    # Subtitle
    if subtitle or author:
        sub_text = subtitle if subtitle else f"Prepared by {author}"
        body_xml_parts.append(
            f'<w:p><w:pPr><w:spacing w:before="0" w:after="360"/></w:pPr>'
            f'<w:r><w:rPr><w:i/><w:sz w:val="24"/><w:color w:val="64748B"/></w:rPr>'
            f'<w:t>{xml_escape(sub_text)}</w:t></w:r></w:p>'
        )

    # Process content line by line
    lines = content.split('\n')
    in_table = False
    table_rows = []

    def format_runs(text: str) -> str:
        """Parse basic markdown bold/italic into w:r runs."""
        # Simple inline formatting parser
        parts = re.split(r'(\*\*[^*]+\*\*|\*[^*]+\*)', text)
        runs = []
        for part in parts:
            if not part:
                continue
            if part.startswith('**') and part.endswith('**'):
                inner = xml_escape(part[2:-2])
                runs.append(f'<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">{inner}</w:t></w:r>')
            elif part.startswith('*') and part.endswith('*'):
                inner = xml_escape(part[1:-1])
                runs.append(f'<w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">{inner}</w:t></w:r>')
            else:
                runs.append(f'<w:r><w:t xml:space="preserve">{xml_escape(part)}</w:t></w:r>')
        return ''.join(runs)

    def flush_native_table():
        nonlocal in_table, table_rows
        if not table_rows:
            in_table = False
            return

        cols = len(table_rows[0])
        tbl = ['<w:tbl>',
               '<w:tblPr><w:tblW w:w="0" w:type="auto"/>'
               '<w:tblBorders>'
               '<w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
               '<w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
               '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
               '<w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
               '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
               '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
               '</w:tblBorders></w:tblPr>']

        for row_idx, row in enumerate(table_rows):
            is_header = (row_idx == 0)
            tbl.append('<w:tr>')
            for cell_val in row[:cols]:
                shading = '0F172A' if is_header else ('F8FAFC' if row_idx % 2 == 1 else 'FFFFFF')
                tbl.append('<w:tc>')
                tbl.append(f'<w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="{shading}"/>'
                           f'<w:tcMar><w:top w:w="120" w:type="dxa"/><w:bottom w:w="120" w:type="dxa"/>'
                           f'<w:left w:w="180" w:type="dxa"/><w:right w:w="180" w:type="dxa"/></w:tcMar></w:tcPr>')
                if is_header:
                    tbl.append(f'<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>'
                               f'<w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr>'
                               f'<w:t>{xml_escape(cell_val.strip())}</w:t></w:r></w:p>')
                else:
                    tbl.append(f'<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>'
                               f'{format_runs(cell_val.strip())}</w:p>')
                tbl.append('</w:tc>')
            tbl.append('</w:tr>')

        tbl.append('</w:tbl>')
        body_xml_parts.append(''.join(tbl))
        # Add space after table
        body_xml_parts.append('<w:p><w:pPr><w:spacing w:before="120" w:after="120"/></w:pPr></w:p>')
        table_rows = []
        in_table = False

    i = 0
    while i < len(lines):
        line = lines[i].rstrip()

        # Check for markdown table line
        if '|' in line and line.strip().startswith('|') and line.strip().endswith('|'):
            cells = [c.strip() for c in line.strip().strip('|').split('|')]
            if all(set(c).issubset({'-', ':', ' '}) for c in cells):
                i += 1
                continue
            in_table = True
            table_rows.append(cells)
            i += 1
            continue
        elif in_table:
            flush_native_table()

        if not line.strip():
            i += 1
            continue

        if line.startswith('# '):
            flush_native_table()
            text = line[2:].strip()
            body_xml_parts.append(
                f'<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>'
                f'<w:r><w:t>{xml_escape(text)}</w:t></w:r></w:p>'
            )
        elif line.startswith('## '):
            flush_native_table()
            text = line[3:].strip()
            body_xml_parts.append(
                f'<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr>'
                f'<w:r><w:t>{xml_escape(text)}</w:t></w:r></w:p>'
            )
        elif line.startswith('### '):
            flush_native_table()
            text = line[4:].strip()
            body_xml_parts.append(
                f'<w:p><w:pPr><w:pStyle w:val="Heading3"/></w:pPr>'
                f'<w:r><w:t>{xml_escape(text)}</w:t></w:r></w:p>'
            )
        elif line.startswith('- ') or line.startswith('* '):
            flush_native_table()
            text = line[2:].strip()
            body_xml_parts.append(
                f'<w:p><w:pPr><w:ind w:left="720" w:hanging="360"/><w:spacing w:after="60"/></w:pPr>'
                f'<w:r><w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol"/></w:rPr><w:t>• </w:t></w:r>'
                f'{format_runs(text)}</w:p>'
            )
        elif line.startswith('1. ') or (len(line) > 2 and line[0].isdigit() and line[1:3] == '. '):
            flush_native_table()
            num = line.split('.')[0]
            text = line[len(num) + 2:].strip()
            body_xml_parts.append(
                f'<w:p><w:pPr><w:ind w:left="720" w:hanging="360"/><w:spacing w:after="60"/></w:pPr>'
                f'<w:r><w:rPr><w:b/></w:rPr><w:t>{num}. </w:t></w:r>'
                f'{format_runs(text)}</w:p>'
            )
        else:
            flush_native_table()
            body_xml_parts.append(
                f'<w:p><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr>'
                f'{format_runs(line)}</w:p>'
            )
        i += 1

    if in_table:
        flush_native_table()

    # Document body with 1-inch (1440 dxa) standard margins
    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">\n'
        '  <w:body>\n'
        + '\n'.join(body_xml_parts)
        + '\n    <w:sectPr><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>\n'
        '  </w:body>\n'
        '</w:document>'
    )

    parent_dir = os.path.dirname(os.path.abspath(out_path))
    if parent_dir and not os.path.exists(parent_dir):
        os.makedirs(parent_dir, exist_ok=True)

    with zipfile.ZipFile(out_path, 'w', zipfile.ZIP_DEFLATED) as zf:
        zf.writestr('[Content_Types].xml', content_types_xml)
        zf.writestr('_rels/.rels', rels_xml)
        zf.writestr('word/_rels/document.xml.rels', doc_rels_xml)
        zf.writestr('word/styles.xml', styles_xml)
        zf.writestr('word/document.xml', document_xml)

    print(f"[OK] Created Word document: {out_path} (via built-in OpenXML engine)")


# ---------------------------------------------------------------------------
# Python-docx Library Implementation (Used when python-docx is installed)
# ---------------------------------------------------------------------------

def set_cell_background(cell, fill_hex):
    """Set cell shading color in hex (e.g. '1E293B')."""
    shading_elm = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    cell._tc.get_or_add_tcPr().append(shading_elm)


def set_cell_margins(cell, top=120, bottom=120, left=180, right=180):
    """Set internal cell padding in dxa (1 pt = 20 dxa)."""
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement('w:tcMar')
    for name, val in [('top', top), ('bottom', bottom), ('left', left), ('right', right)]:
        node = OxmlElement(f'w:{name}')
        node.set(qn('w:w'), str(val))
        node.set(qn('w:type'), 'dxa')
        tcMar.append(node)
    tcPr.append(tcMar)


def build_docx_with_library(title: str, subtitle: str, content: str, out_path: str, author: str = ""):
    """Build docx using python-docx."""
    doc = Document()

    for section in doc.sections:
        section.top_margin = Inches(1.0)
        section.bottom_margin = Inches(1.0)
        section.left_margin = Inches(1.0)
        section.right_margin = Inches(1.0)

    normal_style = doc.styles['Normal']
    normal_style.font.name = 'Calibri'
    normal_style.font.size = Pt(11)
    normal_style.font.color.rgb = RGBColor(0x1F, 0x29, 0x37)

    # Title
    p_title = doc.add_paragraph()
    p_title.paragraph_format.space_before = Pt(0)
    p_title.paragraph_format.space_after = Pt(4)
    run_title = p_title.add_run(title)
    run_title.font.name = 'Calibri'
    run_title.font.size = Pt(24)
    run_title.font.bold = True
    run_title.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

    # Subtitle
    if subtitle or author:
        sub_text = subtitle if subtitle else f"Prepared by {author}"
        p_sub = doc.add_paragraph()
        p_sub.paragraph_format.space_after = Pt(18)
        run_sub = p_sub.add_run(sub_text)
        run_sub.font.name = 'Calibri'
        run_sub.font.size = Pt(12)
        run_sub.font.italic = True
        run_sub.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    lines = content.split('\n')
    in_table = False
    table_rows = []

    def flush_table():
        nonlocal in_table, table_rows
        if not table_rows:
            in_table = False
            return

        cols = len(table_rows[0])
        table = doc.add_table(rows=len(table_rows), cols=cols)
        table.alignment = WD_TABLE_ALIGNMENT.CENTER

        for row_idx, row_data in enumerate(table_rows):
            row = table.rows[row_idx]
            is_header = (row_idx == 0)
            for col_idx, cell_value in enumerate(row_data[:cols]):
                cell = row.cells[col_idx]
                cell.text = cell_value.strip()
                p = cell.paragraphs[0]
                p.paragraph_format.space_after = Pt(0)
                if is_header:
                    set_cell_background(cell, '0F172A')
                    set_cell_margins(cell, top=140, bottom=140, left=180, right=180)
                    for run in p.runs:
                        run.font.bold = True
                        run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
                else:
                    bg = 'F8FAFC' if row_idx % 2 == 1 else 'FFFFFF'
                    set_cell_background(cell, bg)
                    set_cell_margins(cell, top=100, bottom=100, left=180, right=180)

        p_after = doc.add_paragraph()
        p_after.paragraph_format.space_before = Pt(6)
        p_after.paragraph_format.space_after = Pt(6)
        table_rows = []
        in_table = False

    i = 0
    while i < len(lines):
        line = lines[i].rstrip()
        if '|' in line and line.strip().startswith('|') and line.strip().endswith('|'):
            cells = [c.strip() for c in line.strip().strip('|').split('|')]
            if all(set(c).issubset({'-', ':', ' '}) for c in cells):
                i += 1
                continue
            in_table = True
            table_rows.append(cells)
            i += 1
            continue
        elif in_table:
            flush_table()

        if not line.strip():
            i += 1
            continue

        if line.startswith('# '):
            flush_table()
            h = doc.add_heading(line[2:].strip(), level=1)
            h.paragraph_format.space_before = Pt(14)
            h.paragraph_format.space_after = Pt(4)
        elif line.startswith('## '):
            flush_table()
            h = doc.add_heading(line[3:].strip(), level=2)
            h.paragraph_format.space_before = Pt(12)
            h.paragraph_format.space_after = Pt(4)
        elif line.startswith('### '):
            flush_table()
            h = doc.add_heading(line[4:].strip(), level=3)
            h.paragraph_format.space_before = Pt(10)
            h.paragraph_format.space_after = Pt(3)
        elif line.startswith('- ') or line.startswith('* '):
            flush_table()
            p = doc.add_paragraph(line[2:].strip(), style='List Bullet')
            p.paragraph_format.space_after = Pt(3)
        elif line.startswith('1. ') or (len(line) > 2 and line[0].isdigit() and line[1:3] == '. '):
            flush_table()
            p = doc.add_paragraph(line[3:].strip(), style='List Number')
            p.paragraph_format.space_after = Pt(3)
        else:
            flush_table()
            p = doc.add_paragraph(line)
            p.paragraph_format.space_after = Pt(6)
            p.paragraph_format.line_spacing = 1.15
        i += 1

    if in_table:
        flush_table()

    parent_dir = os.path.dirname(os.path.abspath(out_path))
    if parent_dir and not os.path.exists(parent_dir):
        os.makedirs(parent_dir, exist_ok=True)

    doc.save(out_path)
    print(f"[OK] Created Word document: {out_path} (via python-docx)")


def main():
    parser = argparse.ArgumentParser(description="Create styled Word (.docx) document")
    parser.add_argument("--out", "-o", default=os.path.join(os.environ.get("FLEXCREW_OUTPUT_DIR", "."), "output.docx"), help="Output file path")
    parser.add_argument("--title", "-t", default="Document", help="Document title")
    parser.add_argument("--subtitle", "-s", default="", help="Document subtitle")
    parser.add_argument("--author", "-a", default="FlexCrew Cowork", help="Author name")
    parser.add_argument("--input", "-i", help="Input markdown or text file")
    parser.add_argument("--content", "-c", help="Inline markdown or text content")

    args = parser.parse_args()

    content = ""
    if args.input and not os.path.isfile(args.input):
        parser.error(f"Input file not found: {args.input}")
    if args.input:
        with open(args.input, "r", encoding="utf-8") as f:
            content = f.read()
    elif args.content:
        content = args.content
    else:
        content = (
            "## Executive Overview\n\n"
            "This document was generated automatically by the FlexCrew docx engine.\n\n"
            "## Key Highlights\n\n"
            "- Professional 1-inch margins and clear typography\n"
            "- Native Word heading hierarchy\n"
            "- Styled data tables with header shading\n"
        )

    if HAS_DOCX_LIB:
        build_docx_with_library(
            title=args.title,
            subtitle=args.subtitle,
            content=content,
            out_path=args.out,
            author=args.author,
        )
    else:
        build_docx_native(
            title=args.title,
            subtitle=args.subtitle,
            content=content,
            out_path=args.out,
            author=args.author,
        )


if __name__ == "__main__":
    main()
