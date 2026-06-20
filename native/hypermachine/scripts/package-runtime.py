#!/usr/bin/env python3
"""Create the release manifest after joining independently built guest and macOS artifacts."""
import argparse
import hashlib
import json
import pathlib
from kernel_image import validate_image

parser = argparse.ArgumentParser()
parser.add_argument('directory', type=pathlib.Path)
parser.add_argument('--version', required=True)
args = parser.parse_args()
try:
    validate_image((args.directory / 'vmlinux-aarch64').read_bytes())
except (ValueError, OSError) as error:
    parser.exit(1, f'Cannot package native runtime: {error}\n')
assets = []
for name in ('vz-runner', 'vz-runner.capabilities.json', 'vmlinux-aarch64', 'initrd-aarch64.gz'):
    data = (args.directory / name).read_bytes()
    if not data:
        raise SystemExit(f'Empty runtime asset: {name}')
    assets.append(dict(name=name, size=len(data), sha256=hashlib.sha256(data).hexdigest()))
manifest = dict(protocolVersion=1, platform='darwin', arch='arm64', version=args.version, files=assets)
(args.directory / 'runtime-manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
