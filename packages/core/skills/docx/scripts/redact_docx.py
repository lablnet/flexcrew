#!/usr/bin/env python3
"""Redact email/phone text across OOXML runs and parts; publish only verified packages."""
import argparse
import os
from pathlib import Path
import re
import sys
import tempfile
import zipfile
from xml.dom import Node, minidom

EMAIL_REGEX = r'[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-]+'
PHONE_REGEX = r'\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}'


def text_nodes(node):
    """Collect visible/field text without introducing XML indentation between runs."""
    for child in node.childNodes:
        if child.nodeType in (Node.TEXT_NODE, Node.CDATA_SECTION_NODE):
            if child.data.strip() or getattr(child.parentNode, 'localName', '') in ('t', 'delText', 'instrText'):
                yield child
        else:
            yield from text_nodes(child)


def redact_nodes(nodes, pattern, replacement):
    """Map match offsets back to their original runs, retaining surrounding formatting."""
    joined = ''.join(node.data for node in nodes)
    positions = []
    offset = 0
    for node in nodes:
        positions.append((node, offset, offset + len(node.data)))
        offset += len(node.data)
    # Reverse order keeps earlier offsets valid when replacements change lengths.
    for match in reversed(list(pattern.finditer(joined))):
        first = True
        for node, start, end in positions:
            if end <= match.start() or start >= match.end():
                continue
            left, right = max(0, match.start() - start), min(end - start, match.end() - start)
            node.data = node.data[:left] + (replacement if first else '') + node.data[right:]
            first = False


def redact_xml(content, patterns):
    if b'<!DOCTYPE' in content.upper() or b'<!ENTITY' in content.upper():
        raise ValueError('DTD/entity declarations are unsupported in document parts')
    document = minidom.parseString(content)
    groups = []
    covered = set()
    for element in document.getElementsByTagName('*'):
        if element.localName == 'p':
            nodes = list(text_nodes(element))
            # Nested paragraphs (for example text boxes) are processed with their outer group.
            nodes = [node for node in nodes if id(node) not in covered]
            if nodes:
                groups.append(nodes)
                covered.update(map(id, nodes))
    for node in text_nodes(document):
        if id(node) not in covered:
            groups.append([node])
    for pattern, replacement in patterns:
        for group in groups:
            redact_nodes(group, pattern, replacement)
        for element in document.getElementsByTagName('*'):
            for name in list(element.attributes.keys()):
                if name == 'xmlns' or name.startswith('xmlns:'):
                    continue
                element.setAttribute(name, pattern.sub(replacement, element.getAttribute(name)))
    # Verify the same logical streams, not just raw XML bytes where runs hide matches.
    for pattern, _replacement in patterns:
        if any(pattern.search(''.join(node.data for node in group)) for group in groups):
            raise ValueError('Sensitive text remains after redaction')
    return document.toxml(encoding='utf-8')


def redact_file(input_path, output_path, redact_emails, redact_phones):
    if not redact_emails and not redact_phones:
        raise ValueError('Select --emails and/or --phones')
    patterns = [(re.compile(expression), replacement) for enabled, expression, replacement in (
        (redact_emails, EMAIL_REGEX, '[REDACTED EMAIL]'),
        (redact_phones, PHONE_REGEX, '[REDACTED PHONE]'),
    ) if enabled]
    destination = Path(output_path).resolve()
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.redact-', dir=destination.parent) as temporary:
        staged = Path(temporary) / 'redacted.docx'
        with zipfile.ZipFile(input_path, 'r') as source:
            entries = source.infolist()
            if len(entries) > 20000 or sum(item.file_size for item in entries) > 128 * 1024 * 1024:
                raise ValueError('Document exceeds redaction package limits')
            if any('/embeddings/' in item.filename or item.filename.endswith('.bin') for item in entries):
                raise ValueError('Embedded objects or binary parts require separate redaction; no deliverable was published')
            with zipfile.ZipFile(staged, 'w', zipfile.ZIP_DEFLATED) as output:
                for item in entries:
                    content = source.read(item.filename)
                    if item.filename.endswith(('.xml', '.rels')):
                        content = redact_xml(content, patterns)
                    output.writestr(item, content)
        os.replace(staged, destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', help='Input DOCX')
    parser.add_argument('output', nargs='?', default=None)
    parser.add_argument('--emails', action='store_true')
    parser.add_argument('--phones', action='store_true')
    args = parser.parse_args()
    try:
        source = Path(args.input).resolve(strict=True)
        output = args.output or Path(os.environ.get('FLEXCREW_OUTPUT_DIR', '.')) / ('redacted_' + source.name)
        redact_file(source, output, args.emails, args.phones)
        print(f'[OK] Text redaction verified: {output}. Images require separate visual review.')
    except Exception as error:
        print(f'[ERROR] {error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
