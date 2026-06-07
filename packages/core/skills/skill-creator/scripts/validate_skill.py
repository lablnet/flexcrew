#!/usr/bin/env python3
"""Validate a FlexCrew skill's metadata, resource references, scripts and dependency declarations."""
import argparse
import ast
import json
from pathlib import Path
import re
import sys


def validate_skill(directory):
    root = Path(directory).resolve()
    file = root / 'SKILL.md'
    errors = []
    if not file.is_file():
        return ['Missing SKILL.md']
    text = file.read_text(encoding='utf8')
    frontmatter = re.match(r'^---\r?\n(.*?)\r?\n---(?:\r?\n|$)', text, re.S)
    if not frontmatter:
        return ['Missing YAML frontmatter']
    fields = frontmatter.group(1)
    name = re.search(r'^name:\s*([a-z0-9-]+)\s*$', fields, re.M)
    if not name or len(name.group(1)) > 64:
        errors.append('name must use lowercase letters/digits/hyphens and be at most 64 characters')
    if not re.search(r'^description:\s*\S', fields, re.M):
        errors.append('Missing description')
    if 'Use when handling' in fields:
        errors.append('Description must explain a concrete trigger')
    for reference in re.findall(r'`((?:tasks|references|scripts|assets|examples|ooxml|troubleshooting)/[^`]+)`', text):
        if '<' in reference or ' ' in reference:
            continue
        candidate = (root / reference).resolve()
        if not candidate.is_relative_to(root) or not candidate.exists():
            errors.append(f'Missing or escaping resource: {reference}')
    scripts = root / 'scripts'
    if scripts.is_dir() and list(scripts.glob("*.py")):
        dependencies = scripts / 'requirements.json'
        try:
            manifest = json.loads(dependencies.read_text())
            if not isinstance(manifest, dict):
                raise ValueError('Expected an object')
        except (OSError, ValueError) as error:
            errors.append(f'Invalid scripts/requirements.json: {error}')
            manifest = {}
        for script in scripts.glob('*.py'):
            try:
                ast.parse(script.read_text(encoding='utf8'))
            except SyntaxError as error:
                errors.append(f'{script.name}: {error}')
            requirements = manifest.get('scripts/' + script.name)
            if not isinstance(requirements, dict) or any(not isinstance(requirements.get(key), list) for key in ('python', 'binaries')):
                errors.append(f'Missing dependency declaration: {script.name}')
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path')
    parser.add_argument('--all', action='store_true', help='Validate every child skill folder')
    args = parser.parse_args()
    root = Path(args.path)
    folders = sorted(p.parent for p in root.glob('*/SKILL.md')) if args.all else [root]
    failed = 0
    if not folders:
        parser.error('No skill packages found')
    for folder in folders:
        errors = validate_skill(folder)
        if errors:
            failed += 1
            print(f'[FAIL] {folder.name}: ' + '; '.join(errors), file=sys.stderr)
    print(f'Validated {len(folders)} skill packages; {failed} failed.')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
