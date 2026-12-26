"""Snapshot or restore into a NEW database. Source must be a trusted local file."""
import argparse
from pathlib import Path
import sqlite3
import os

parser = argparse.ArgumentParser()
parser.add_argument("operation",choices=("backup","restore"))
parser.add_argument("source",type=Path)
parser.add_argument("destination",type=Path)
args=parser.parse_args()
source=args.source.resolve(strict=True)
dest=args.destination.absolute()
if source==dest or not source.is_file():
    raise SystemExit("Invalid source or destination")
os.umask(0o077)


def check(db):
    if db.execute("PRAGMA integrity_check").fetchall()!=[("ok",)]:
        raise SystemExit("Integrity check failed")
    if db.execute("PRAGMA foreign_key_check").fetchall():
        raise SystemExit("Foreign key check failed")
    if db.execute("PRAGMA user_version").fetchone()[0]!=2:
        raise SystemExit("Expected a v2 database")
    db.execute("SELECT verified FROM users LIMIT 1")


src=sqlite3.connect(source.as_uri()+"?mode=ro",uri=True)
check(src)
# Never write to an existing target, even if names are aliases.
with dest.open("xb"):
    pass
dst=sqlite3.connect(dest)
try:
    src.backup(dst)
    check(dst)
    if args.operation=="restore":
        with dst:
            for table in ("sessions","mail_codes","invitations"):
                dst.execute("DELETE FROM "+table)
        dst.execute("VACUUM")
        check(dst)
finally:
    dst.close()
    src.close()
print("SQLite copy verified")
