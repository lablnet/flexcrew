#!/bin/sh
set -eu
# Distribution packages may place tools in /bin, /usr/bin, or /sbin.
# Resolve once during image construction; execution uses fixed, host-independent paths.
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
mkdir -p /opt/flexcrew/bin
for tool in unshare setpriv tini; do
    source="$(command -v "$tool" || true)"
    if [ -z "$source" ] || [ ! -x "$source" ]; then
        printf 'ERROR: required guest tool is missing: %s\n' "$tool" >&2
        exit 1
    fi
    printf 'Guest tool: %s -> %s\n' "$tool" "$source"
    ln -s "$source" "/opt/flexcrew/bin/$tool"
done
# Do not accidentally select a reduced BusyBox applet lacking required isolation features.
/opt/flexcrew/bin/unshare --help > /tmp/unshare-help
/opt/flexcrew/bin/setpriv --help > /tmp/setpriv-help
grep -q -- '--mount-proc' /tmp/unshare-help || { printf 'ERROR: unshare lacks --mount-proc\n' >&2; exit 1; }
grep -q -- '--bounding-set' /tmp/setpriv-help || { printf 'ERROR: setpriv lacks --bounding-set\n' >&2; exit 1; }
/opt/flexcrew/bin/tini --version
rm /tmp/unshare-help /tmp/setpriv-help
