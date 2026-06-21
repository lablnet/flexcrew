#!/usr/bin/env python3
"""Build explicit local Linux KVM or Windows WSL2 packages. Docker is build-only."""
import argparse
import hashlib
import json
import pathlib
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--platform', choices=['linux', 'win32'], required=True)
    parser.add_argument('--arch', choices=['x64', 'arm64'], required=True)
    parser.add_argument('--version', default='local-dev')
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    native = pathlib.Path(__file__).resolve().parents[1]
    output = pathlib.Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    if ',' in str(output) or '\n' in str(output):
        raise ValueError('Build output paths cannot contain commas or newlines.')
    architecture = 'amd64' if args.arch == 'x64' else 'arm64'
    image = f'flexcrew-native-guest:{architecture}'
    subprocess.run(['docker', 'build', '--platform', 'linux/' + architecture, '-t', image, str(native / 'guest')], check=True)
    if args.platform == 'win32':
        created = subprocess.check_output(['docker', 'create', '--platform', 'linux/' + architecture, image], text=True).strip()
        try:
            with (output / 'rootfs.tar').open('wb') as stream:
                subprocess.run(['docker', 'export', created], stdout=stream, check=True)
        finally:
            subprocess.run(['docker', 'rm', created], check=True)
        names = ['rootfs.tar']
    else:
        script = '''cp /boot/vmlinuz-virt /out/kernel.source
cd /
find . -xdev \\( -path ./out -o -path ./proc -o -path ./sys -o -path ./dev -o -path ./run -o -path ./tmp -o -path ./boot \\) -prune -o -print0 | sort -z | cpio --null --owner=0:0 -o -H newc | gzip -n -9 > /out/initrd.gz
'''
        subprocess.run(['docker', 'run', '--rm', '--platform', 'linux/' + architecture, '--network=none', '--cap-drop=ALL', '--security-opt=no-new-privileges',
                        '--mount', f'type=bind,src={output},dst=/out', '--entrypoint', '/bin/sh', image, '-ec', script], check=True)
        if args.arch == 'arm64':
            subprocess.run([sys.executable, str(native / 'scripts/kernel_image.py'), str(output / 'kernel.source'), str(output / 'kernel')], check=True)
        else:
            # x86 QEMU direct boot accepts Alpine's bzImage; never run ARM64 normalization on it.
            kernel = (output / 'kernel.source').read_bytes()
            if len(kernel) < 0x206 or kernel[0x202:0x206] != b'HdrS':
                raise ValueError('Expected an x86 Linux bzImage.')
            (output / 'kernel').write_bytes(kernel)
        names = ['kernel', 'initrd.gz']
    files = []
    for name in names:
        filename = output / name
        digest = hashlib.sha256()
        with filename.open('rb') as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                digest.update(chunk)
        files.append(dict(name=name, size=filename.stat().st_size, sha256=digest.hexdigest()))
    (output / 'runtime-manifest.json').write_text(json.dumps(dict(protocolVersion=1, platform=args.platform, arch=args.arch, version=args.version, files=files), indent=2) + '\n')
    print(f'Local {args.platform}/{args.arch} package written to {output}. Install this folder in Settings → Virtual machines.')


if __name__ == '__main__':
    main()
