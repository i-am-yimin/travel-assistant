"""Run only inside the isolated CI volume with synthetic records."""
import os
from pathlib import Path
import sqlite3
import stat
import subprocess
import sys
import tempfile

from volume_guard import DATA, check, secure_volume


def verify(path, mode=0o600):
    meta = path.lstat()
    assert meta.st_uid == os.geteuid() and stat.S_IMODE(meta.st_mode) == mode


verify(DATA, 0o700)
db = DATA / "travel.sqlite3"
verify(db)
with tempfile.TemporaryDirectory(dir=DATA) as tmp:
    root = Path(tmp)
    backup = root / "copy.sqlite3"
    restored = root / "travel.sqlite3"
    for action, src, dst in (("backup", db, backup), ("restore", backup, restored)):
        subprocess.run([sys.executable, "-I", "backup.py", action, src, dst], check=True)
        verify(dst)

    connection = sqlite3.connect(restored)
    assert connection.execute("PRAGMA journal_mode").fetchone()[0] == "delete"
    connection.execute("CREATE TABLE ci_test(x)")
    connection.execute("INSERT INTO ci_test VALUES (1)")
    verify(root / "travel.sqlite3-journal")
    connection.rollback()
    assert connection.execute("PRAGMA journal_mode=WAL").fetchone()[0] == "wal"
    connection.execute("INSERT INTO ci_test VALUES (2)")
    connection.commit()
    for suffix in ("-wal", "-shm"):
        verify(root / ("travel.sqlite3" + suffix))
    connection.close()
    assert sqlite3.connect(restored).execute("PRAGMA integrity_check").fetchone()[0] == "ok"

    def reject():
        try:
            secure_volume(root)
        except PermissionError:
            return
        raise AssertionError("unsafe volume accepted")

    restored.chmod(0o644)
    link = root / "travel.sqlite3-journal"
    link.symlink_to(backup)
    reject()
    verify(restored, 0o644)
    link.unlink()
    os.link(backup, link)
    reject()
    link.unlink()
    restored.chmod(0o400)
    reject()
    verify(restored, 0o400)
    verify(backup)
    try:
        check(Path("/").stat(), True)
    except PermissionError:
        pass
    else:
        raise AssertionError("foreign owner accepted")

print("PASS: modes 0700/0600, rollback journal, WAL, SHM, backup, restore, unsafe volume refusal")
