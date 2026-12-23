"""Single request worker. stdin and stdout are private pipes to the Node server."""
import hashlib
import hmac
import json
from pathlib import Path
import secrets
import os
import uuid
import sqlite3
import sys
import time

root = Path(__file__).resolve().parent
folder = root / "private" / ("tests" if sys.argv[1] == "test" else ("production" if os.environ.get("NODE_ENV")=="production" else "accounts"))
if sys.argv[1]=='test':
    folder=folder / str(uuid.UUID(os.environ['TRAVEL_TEST']))
folder.mkdir(exist_ok=True, parents=True)
db = sqlite3.connect(folder / "travel.sqlite3", timeout=5)
db.row_factory = sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
if db.execute("PRAGMA user_version").fetchone()[0] == 0:
    db.executescript((root / "schema.sql").read_text(encoding="utf-8-sig"))
if db.execute("PRAGMA user_version").fetchone()[0] != 1:
    raise RuntimeError("unknown migration")
q = json.load(sys.stdin)
action, data, sid = q["action"], q["data"], q["session"]
now = int(time.time())


def run(sql, *params):
    return db.execute(sql, params)


def one(sql, *params):
    return run(sql, *params).fetchone()


def uid():
    return secrets.token_urlsafe(18)


def throttle(name, maximum, seconds):
    key = hashlib.sha256(name.encode()).hexdigest()
    run("""INSERT INTO limits VALUES (?,1,?) ON CONFLICT(bucket)
        DO UPDATE SET attempts=attempts+1""", key, now+seconds)
    return one("SELECT attempts FROM limits WHERE bucket=?",key)[0] > maximum


def auth():
    email = data["email"]
    if throttle("auth-ip"+q["ip"], 30, 900) or throttle("auth:"+email, 8, 900):
        return 429, {}
    db.commit()
    row = one("SELECT * FROM users WHERE email=?", email)
    salt = row["salt"] if row else secrets.token_bytes(24)
    digest = hashlib.scrypt(data["password"].encode(),salt=salt,n=131072,r=8,p=1,
                            maxmem=256*1024*1024,dklen=64)
    db.execute("BEGIN IMMEDIATE")
    if action == "register":
        run("INSERT OR IGNORE INTO users VALUES (?,?,?,?,?)",uid(),email,salt,digest,now)
        return 202, {}
    if not hmac.compare_digest(digest, row["digest"] if row else bytes(64)) or not row:
        return 401, {}
    run("DELETE FROM sessions WHERE digest=?",sid)
    run("INSERT INTO sessions VALUES (?,?,?)",q["fresh"],row["id"],now+43200)
    return 200, {}


def read_trip(t):
    plan=json.loads(t["document"])
    plan["expenses"]=[dict(json.loads(x["detail"]),cents=x["cents"]) for x in
        run("SELECT * FROM expenses WHERE trip=? ORDER BY pos", t["id"])]
    plan["checks"]=[x[0] for x in run("SELECT item FROM checks WHERE trip=?", t["id"])]
    return dict(id=t["id"],version=t["version"],role=t["access"],plan=plan)


def write_trip(trip, user, new):
    plan=data["plan"]
    bills=plan.pop("expenses")
    checks=plan.pop("checks")
    if new:
        run("INSERT INTO trips VALUES (?,?,?,1,?)",trip,user,json.dumps(plan),now)
    else:
        if type(data.get("version")) is not int:
            return 400, {}
        changed=run("""UPDATE trips SET document=?,version=version+1,modified=?
                     WHERE id=? AND version=?""",json.dumps(plan),now,trip,data["version"])
        if not changed.rowcount:
            return 409, {}
        run("DELETE FROM expenses WHERE trip=?",trip)
        run("DELETE FROM checks WHERE trip=?",trip)
    for pos,x in enumerate(bills):
        run("INSERT INTO expenses VALUES(?,?,?,?)",trip,pos,x.pop("cents"),json.dumps(x))
    db.executemany("INSERT INTO checks VALUES (?,?)",[(trip,x) for x in checks])
    return 200,dict(id=trip,version=1 if new else data["version"]+1)


def handle():
    db.execute("BEGIN IMMEDIATE")
    for table in ("limits","sessions","invitations"):
        run("DELETE FROM "+table+" WHERE expires<=?",now)
    if action in ("register","login"):
        return auth()
    who=one("""SELECT u.id,u.email FROM users u JOIN sessions s ON s.user=u.id
               WHERE s.digest=? AND s.expires>?""",sid,now)
    if not who:
        return 401, {}
    me=who["id"]
    if action=="logout":
        run("DELETE FROM sessions WHERE digest=?",sid)
        return 200, {}
    if action=="state":
        trips=run("""SELECT t.*,CASE WHEN owner=? THEN 'owner' ELSE m.role END AS access
                   FROM trips t LEFT JOIN members m ON m.trip=t.id AND m.user=?
                   WHERE owner=? OR m.user=? ORDER BY modified DESC,t.rowid DESC""",me,me,me,me)
        invites=run("SELECT id,role,expires FROM invitations WHERE recipient=?",me)
        return 200,dict(account=dict(who),trips=[read_trip(t) for t in trips],
                        invites=[dict(x) for x in invites])
    if data.get("account")!=me:
        return 403, {}
    if action=="create":
        return write_trip(uid(),me,True)
    if action in ("accept","decline"):
        inv=one("SELECT * FROM invitations WHERE id=? AND recipient=? AND expires>?",
                data.get("invite"),me,now)
        if not inv:
            return 404, {}
        if action=="accept":
            run("INSERT INTO members VALUES (?,?,?)",inv["trip"],me,inv["role"])
        run("DELETE FROM invitations WHERE id=?",inv["id"])
        return 200, {}
    trip=data.get("trip")
    t=one("""SELECT t.*, CASE WHEN t.owner=? THEN 'owner' ELSE m.role END AS access
           FROM trips t LEFT JOIN members m ON m.trip=t.id AND m.user=?
           WHERE t.id=? AND (t.owner=? OR m.user=?)""",me,me,trip,me,me)
    if not t:
        return 404, {}
    if action=="read":
        return 200,read_trip(t)
    if action=="save" and t["access"] in ("editor","owner"):
        return write_trip(trip,me,False)
    if t["owner"]!=me:
        return 403, {}
    if action=="delete":
        if data.get("version")!=t["version"]:
            return 409, {}
        run("DELETE FROM trips WHERE id=?",trip)
        return 200, {}
    if action=="members":
        active=run("SELECT user,role FROM members WHERE trip=?",trip)
        pending=run("SELECT id,recipient,role,expires FROM invitations WHERE trip=?",trip)
        return 200,dict(members=[dict(x) for x in active],pending=[dict(x) for x in pending])
    if action=="revoke":
        run("DELETE FROM invitations WHERE id=? AND trip=?",data.get("invite"),trip)
        return 200, {}
    person=data.get("person")
    role=data.get("role")
    if not isinstance(person,str) or person==me or len(person)!=24:
        return 400, {}
    if action=="remove":
        run("DELETE FROM members WHERE user=? AND trip=?",person,trip)
        return 200, {}
    if role not in ("viewer","editor"):
        return 400, {}
    if action=="role":
        run("UPDATE members SET role=? WHERE trip=? AND user=?",role,trip,person)
        return 200, {}
    if action=="invite":
        if throttle("invite:"+me,20,3600):
            return 429, {}
        if not one("SELECT 1 FROM members WHERE trip=? AND user=?",trip,person):
            run("""INSERT OR IGNORE INTO invitations
                 SELECT ?,?,id,?,? FROM users WHERE id=?""",uid(),trip,role,now+172800,person)
        return 202, {}
    return 400, {}


with db:
    result=handle()
print(json.dumps(result))
db.close()
