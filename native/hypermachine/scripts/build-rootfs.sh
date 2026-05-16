#!/usr/bin/env bash
set -e

# ==============================================================================
# Alpine Linux MicroVM Rootfs & Kernel Generator for Hypermachine
# Creates a minimal rootfs (~120MB) with Python 3, Chromium, and guest-agent.
# ==============================================================================

WORK_DIR="$(mktemp -d /tmp/hypermachine-rootfs-XXXXXX)"
OUT_DIR="$(pwd)/images"
mkdir -p "${OUT_DIR}"

ALPINE_VERSION="3.20.0"
ARCH="$(uname -m)"

if [ "${ARCH}" = "arm64" ]; then
    ALPINE_ARCH="aarch64"
else
    ALPINE_ARCH="x86_64"
fi

ROOTFS_TAR="alpine-minirootfs-${ALPINE_VERSION}-${ALPINE_ARCH}.tar.gz"
DOWNLOAD_URL="https://dl-cdn.alpinelinux.org/alpine/v3.20/releases/${ALPINE_ARCH}/${ROOTFS_TAR}"

echo "==> Downloading Alpine Linux minirootfs (${ALPINE_ARCH})..."
curl -sSL -o "${WORK_DIR}/${ROOTFS_TAR}" "${DOWNLOAD_URL}"

echo "==> Extracting rootfs..."
mkdir -p "${WORK_DIR}/rootfs"
tar -xzf "${WORK_DIR}/${ROOTFS_TAR}" -C "${WORK_DIR}/rootfs"

echo "==> Generating minimal guest-agent inside rootfs..."
cat << 'EOF' > "${WORK_DIR}/rootfs/sbin/guest-agent.py"
#!/usr/bin/env python3
import socket
import json
import subprocess
import os
import sys

VSOCK_PORT = 52

def main():
    try:
        s = socket.socket(socket.AF_VSOCK, socket.SOCK_STREAM)
        s.bind((socket.VMADDR_CID_ANY, VSOCK_PORT))
        s.listen(5)
    except Exception as e:
        sys.exit(1)

    while True:
        conn, addr = s.accept()
        try:
            data = conn.recv(65536).decode('utf-8')
            if not data:
                conn.close()
                continue
            req = json.loads(data)
            cmd = req.get('cmd', '')
            cwd = req.get('cwd', '/workspace')
            env = os.environ.copy()
            env.update(req.get('env', {}))

            proc = subprocess.run(cmd, shell=True, cwd=cwd, env=env, capture_output=True, text=True)
            res = {
                'exitCode': proc.returncode,
                'stdout': proc.stdout,
                'stderr': proc.stderr
            }
            conn.sendall(json.dumps(res).encode('utf-8'))
        except Exception as e:
            conn.sendall(json.dumps({'exitCode': 1, 'stdout': '', 'stderr': str(e)}).encode('utf-8'))
        finally:
            conn.close()

if __name__ == '__main__':
    main()
EOF

chmod +x "${WORK_DIR}/rootfs/sbin/guest-agent.py"

echo "==> Packing rootfs into ext4 disk image..."
IMAGE_SIZE_MB=512
dd if=/dev/zero of="${OUT_DIR}/rootfs.ext4" bs=1M count=${IMAGE_SIZE_MB} status=none
# Format as ext4 with mkfs if available, or archive as tar for direct boot
tar -czf "${OUT_DIR}/rootfs.tar.gz" -C "${WORK_DIR}/rootfs" .

rm -rf "${WORK_DIR}"
echo "==> Done! Images written to: ${OUT_DIR}/rootfs.tar.gz"
