#!/usr/bin/env python3
"""Normalize raw, gzip and Linux EFI zboot ARM64 kernels for Apple's direct loader."""
import argparse
import lzma
import pathlib
import struct
import zlib

MAX_IMAGE = 128 * 1024 * 1024


def validate_image(data):
    if len(data) < 64 or len(data) > MAX_IMAGE or data[56:60] != b'ARM\x64':
        raise ValueError('Expected an uncompressed ARM64 Linux Image; rebuild the guest kernel first.')
    image_size = struct.unpack_from('<Q', data, 16)[0]
    if image_size and (image_size < 64 or image_size > len(data)):
        raise ValueError('ARM64 kernel image is truncated.')
    return data


def normalize_image(data):
    if len(data) >= 64 and data[56:60] == b'ARM\x64':
        return validate_image(data)
    if len(data) >= 16 and data[4:8] == b'zimg':
        # Linux drivers/firmware/efi/libstub/zboot-header.S:
        # offset 8: little-endian payload offset; offset 12: compressed payload size.
        offset, size = struct.unpack_from('<II', data, 8)
        if offset < 16 or not size or offset + size > len(data):
            raise ValueError('Invalid EFI zboot payload bounds.')
        data = data[offset:offset + size]
    if data.startswith(b'\x1f\x8b\x08'):
        decoder = zlib.decompressobj(31)
        result = decoder.decompress(data, MAX_IMAGE + 1)
    elif data.startswith(b'\xfd7zXZ\x00'):
        decoder = lzma.LZMADecompressor()
        result = decoder.decompress(data, max_length=MAX_IMAGE + 1)
    else:
        raise ValueError('Unsupported kernel compression; expected raw ARM64, gzip, or gzip/xz EFI zboot.')
    if not decoder.eof or len(result) > MAX_IMAGE:
        raise ValueError('Kernel payload is truncated or exceeds 128 MiB.')
    return validate_image(result)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=pathlib.Path)
    parser.add_argument('destination', type=pathlib.Path, nargs='?')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    try:
        if args.source.stat().st_size > MAX_IMAGE:
            raise ValueError('Input kernel exceeds 128 MiB.')
        data = args.source.read_bytes()
        if args.check:
            validate_image(data)
        else:
            if not args.destination:
                parser.error('Provide a destination or use --check.')
            image = normalize_image(data)
            temporary = args.destination.with_name(args.destination.name + '.partial')
            temporary.write_bytes(image)
            temporary.replace(args.destination)
        print('ARM64 Linux kernel verified.')
    except (ValueError, OSError, zlib.error, lzma.LZMAError) as error:
        parser.exit(1, f'Kernel validation failed: {error}\n')


if __name__ == '__main__':
    main()
