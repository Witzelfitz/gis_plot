#!/usr/bin/env python3
"""Keep a verified off-host copy of the immutable production QR snapshots."""
import fcntl
import hashlib
import os
from pathlib import Path
import re
import subprocess
import tempfile

DEST = Path(os.environ.get("MAP_BACKUP_ROOT", Path.home() / "Documents/Codex/Zivilschutz/Backups/gis_plot")) / "links"
REMOTE = "hostpoint-oasg:.local/share/gis_plot/links/"


def verify(path):
    if not path.is_file() or path.is_symlink() or not re.fullmatch("[a-f0-9]{32}", path.name):
        raise ValueError("Unexpected entry in QR snapshot directory")
    digest = hashlib.sha256(path.read_bytes()).hexdigest()[:32]
    if digest != path.name:
        raise ValueError("QR snapshot failed integrity check")


def backup():
    os.umask(0o077)
    DEST.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (DEST.parent / ".backup.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        with tempfile.TemporaryDirectory(dir=DEST.parent) as temp:
            # A writer may have a temporary file. Only committed names are copied.
            subprocess.run([
                "/usr/bin/rsync", "-rt", "--timeout=60", "-e",
                "/usr/bin/ssh -o BatchMode=yes -o ConnectTimeout=15",
                "--include=" + "[0-9a-f]" * 32, "--exclude=*", REMOTE, temp + "/",
            ], check=True)
            files = list(Path(temp).iterdir())
            if not files:
                raise ValueError("Empty remote snapshot set")
            for path in files:
                verify(path)
            for path in files:
                target = DEST / path.name
                if not target.exists():
                    os.chmod(path, 0o600)
                    os.replace(path, target)
        for path in DEST.iterdir():
            verify(path)
        print(f"Verified {len(files)} production snapshots and {len(list(DEST.iterdir()))} backup files.")


if __name__ == "__main__":
    backup()
