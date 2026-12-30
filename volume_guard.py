"""Validate a dedicated, quiescent SQLite volume before starting Node."""
import os
from pathlib import Path
import stat
import sys

DATA = Path(__file__).resolve().parent / "private" / "production"
FILES = ("travel.sqlite3", "travel.sqlite3-journal", "travel.sqlite3-wal", "travel.sqlite3-shm")


def check(info, directory):
    target = 0o700 if directory else 0o600
    kind = stat.S_ISDIR(info.st_mode) if directory else (
        stat.S_ISREG(info.st_mode) and info.st_nlink == 1
    )
    mode = stat.S_IMODE(info.st_mode)
    # Never grant missing owner permissions or silently accept a shared writer.
    if (not kind or info.st_uid != os.geteuid() or mode & target != target
            or mode & (0o7022 if directory else 0o7133)):
        raise PermissionError("unsafe volume entry")
    return target


def secure_volume(folder):
    if os.geteuid() == 0:
        raise PermissionError("non-root owner required")
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    root = os.open(folder, flags | os.O_DIRECTORY)
    handles = [root]
    try:
        modes = [check(os.fstat(root), True)]
        for name in FILES:
            try:
                info = os.stat(name, dir_fd=root, follow_symlinks=False)
            except FileNotFoundError:
                continue
            check(info, False)
            fd = os.open(name, flags, dir_fd=root)
            handles.append(fd)
            modes.append(check(os.fstat(fd), False))
        for fd, target in zip(handles, modes):
            if stat.S_IMODE(os.fstat(fd).st_mode) != target:
                os.fchmod(fd, target)
            if stat.S_IMODE(os.fstat(fd).st_mode) != target:
                raise PermissionError("mode not enforced")
    finally:
        for fd in handles:
            os.close(fd)


if __name__ == "__main__":
    os.umask(0o077)
    try:
        secure_volume(DATA)
    except OSError:
        sys.exit("Unsafe SQLite volume. Stop service; verify UID, write access, "
                 "links and modes using docs/PREVIEW.md. No automatic chown.")
    os.execvp("node", ["node", "server.js"])
