#!/usr/bin/env python3
"""Trusted setup inside a fresh mount/PID namespace, then irrevocably drop capabilities."""
import json
import os
import pathlib
import resource
import subprocess
import sys
from network_policy import restrict_sockets


def main():
    options = json.load(sys.stdin)
    pathlib.Path(options['cgroup'], 'cgroup.procs').write_text(str(os.getpid()))
    subprocess.run(["/bin/mount", "--make-rprivate", "/"], check=True)
    for target in options["maskPaths"]:
        if os.path.isfile(target):
            subprocess.run(["/bin/mount", "--bind", "/dev/null", target], check=True)
            subprocess.run(["/bin/mount", "-o", "remount,bind,ro", target], check=True)
        elif os.path.exists(target):
            subprocess.run(["/bin/mount", "-t", "tmpfs", "-o", "ro,nosuid,nodev,noexec,size=64k", "tmpfs", target], check=True)
    # Commands cannot rewrite the privileged worker/agent between successive skill probes.
    # A read-only bind of the root leaves explicit workspace and /tmp submounts writable.
    subprocess.run(["/bin/mount", "--rbind", "/", "/"], check=True)
    subprocess.run(["/bin/mount", "-o", "remount,bind,ro", "/"], check=True)
    for target in ('/sys', '/sys/fs/cgroup', '/proc', '/dev'):
        subprocess.run(["/bin/mount", "-o", "remount,bind,ro", target], check=True)
    resource.setrlimit(resource.RLIMIT_NOFILE, (256, 256))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_FSIZE, (256 * 1024 * 1024, 256 * 1024 * 1024))
    os.chdir(options["cwd"])
    environment = {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": "/tmp", "LANG": "C.UTF-8", **options["env"]}
    restrict_sockets()
    os.execve("/opt/flexcrew/bin/setpriv", ["setpriv", "--bounding-set=-all", "--inh-caps=-all", "--ambient-caps=-all", "--no-new-privs", "--", "/bin/sh", "-c", options["cmd"]], environment)


if __name__ == "__main__":
    main()
