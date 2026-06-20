#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NATIVE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
OUTPUT_DIR="${FLEXCREW_VM_OUTPUT:-${NATIVE_DIR}/images}"
mkdir -p "${OUTPUT_DIR}"
python3 "${SCRIPT_DIR}/kernel_image.py" --check "${OUTPUT_DIR}/vmlinux-aarch64"
BUILD_DIR="$(mktemp -d "${TMPDIR:-/tmp}/flexcrew-runner.XXXXXX")"
trap 'rm -rf "${BUILD_DIR}"' EXIT
python3 - "${OUTPUT_DIR}" "${BUILD_DIR}/GuestImageIdentity.swift" <<'PY'
import hashlib, pathlib, sys
root = pathlib.Path(sys.argv[1])
kernel = hashlib.sha256((root / 'vmlinux-aarch64').read_bytes()).hexdigest()
initrd = hashlib.sha256((root / 'initrd-aarch64.gz').read_bytes()).hexdigest()
pathlib.Path(sys.argv[2]).write_text(f'enum GuestImageIdentity {{ static let kernel = "{kernel}"; static let initrd = "{initrd}" }}\n')
PY
xcrun swiftc -parse-as-library -O -target arm64-apple-macos12.0 -module-cache-path "${BUILD_DIR}/module-cache" \
  "${BUILD_DIR}/GuestImageIdentity.swift" "${NATIVE_DIR}/mac/RuntimeImageVerifier.swift" \
  "${NATIVE_DIR}/mac/RunnerConfiguration.swift" "${NATIVE_DIR}/mac/SocketRelay.swift" "${NATIVE_DIR}/mac/runner.swift" \
  -o "${OUTPUT_DIR}/vz-runner"
SIGN_IDENTITY="${FLEXCREW_SIGN_IDENTITY:--}"
if [ "${SIGN_IDENTITY}" = '-' ]; then
  codesign --force --sign - --entitlements "${NATIVE_DIR}/mac/entitlements.plist" "${OUTPUT_DIR}/vz-runner"
else
  codesign --force --options runtime --timestamp --sign "${SIGN_IDENTITY}" --entitlements "${NATIVE_DIR}/mac/entitlements.plist" "${OUTPUT_DIR}/vz-runner"
fi
codesign --verify --strict "${OUTPUT_DIR}/vz-runner"
"${OUTPUT_DIR}/vz-runner" --check-console
"${OUTPUT_DIR}/vz-runner" --capabilities > "${OUTPUT_DIR}/vz-runner.capabilities.json"
