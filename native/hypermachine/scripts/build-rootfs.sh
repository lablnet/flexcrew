#!/usr/bin/env bash
# Build a bootable, diskless ARM64 Linux guest. Requires Docker with ARM64 build support.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NATIVE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
OUTPUT_DIR="${FLEXCREW_VM_OUTPUT:-${NATIVE_DIR}/images}"
GUEST_IMAGE="flexcrew-native-guest:arm64"
mkdir -p "${OUTPUT_DIR}"
OUTPUT_DIR="$(cd "${OUTPUT_DIR}" && pwd)"
docker build --platform linux/arm64 -t "${GUEST_IMAGE}" "${NATIVE_DIR}/guest"
docker run --rm --platform linux/arm64 --network=none --cap-drop=ALL --security-opt=no-new-privileges \
  --mount "type=bind,src=${OUTPUT_DIR},dst=/out" --entrypoint /bin/sh "${GUEST_IMAGE}" -ec '
    cp /boot/vmlinuz-virt /out/vmlinuz-aarch64.source
    cd /
    find . -xdev \( -path ./out -o -path ./proc -o -path ./sys -o -path ./dev -o -path ./run -o -path ./tmp -o -path ./boot \) -prune -o -print0 \
      | sort -z | cpio --null --owner=0:0 -o -H newc 2>/out/cpio.log | gzip -n -9 > /out/initrd-aarch64.gz
    apk info -v > /out/guest-packages.txt
    python3 -m pip freeze >> /out/guest-packages.txt
    test -s /out/vmlinuz-aarch64.source
    test -s /out/initrd-aarch64.gz
  '
python3 "${SCRIPT_DIR}/kernel_image.py" "${OUTPUT_DIR}/vmlinuz-aarch64.source" "${OUTPUT_DIR}/vmlinux-aarch64"
printf 'Boot components written to %s\n' "${OUTPUT_DIR}"
