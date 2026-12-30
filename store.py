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
is_test=sys.argv[1]=='test' and os.environ.get('NODE_ENV')=='test'
if is_test:
    folder=folder / str(uuid.UUID(os.environ['TRAVEL_TEST']))
os.umask(0o077)
folder.mkdir(mode=0o700, exist_ok=True, parents=True)
db = sqlite3.connect(folder / "travel.sqlite3", timeout=5)
db.row_factory = sqlite3.Row
db.execute("PRAGMA foreign_keys=ON")
with db:
    db.execute("BEGIN IMMEDIATE")
    version=db.execute("PRAGMA user_version").fetchone()[0]
    if version not in (0,1,2):
        raise RuntimeError("unknown migration")
    # Migration files here contain simple statements only. The outer lock
    # keeps concurrent first requests from applying a migration twice.
    for filename in (["schema.sql"] if not version else []) + (["migration-002.sql"] if version<2 else []):
        for statement in (root/filename).read_text(encoding="utf-8-sig").split(";"):
            if statement.strip() not in ("","BEGIN IMMEDIATE","COMMIT"):
                db.execute(statement)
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


def password_hash(text, salt):
    return hashlib.scrypt(text.encode(),salt=salt,n=131072,r=8,p=1,
                          maxmem=256*1024*1024,dklen=64)


def set_password(user):
    salt=secrets.token_bytes(24)
    run("UPDATE users SET salt=?,digest=? WHERE id=?",salt,
        password_hash(data["newPassword"],salt),user)
    run("DELETE FROM sessions WHERE user=?",user)
    run("DELETE FROM mail_codes WHERE user=?",user)


def issue(row,purpose):
    # Test transport is never selected by an HTTP request.
    if not is_test:
        return 503, {}
    if not row or (purpose=="verify" and row["verified"]):
        return 202, {}
    code=secrets.token_urlsafe(32)
    run("DELETE FROM mail_codes WHERE user=? AND purpose=?",row["id"],purpose)
    run("INSERT INTO mail_codes VALUES(?,?,?,?)",hashlib.sha256(code.encode()).digest(),
        row["id"],purpose,now+600)
    # This private file represents a message delivered to a test mailbox.
    mailbox=folder/(row["id"]+"-"+purpose+".txt")
    mailbox.write_text(code,encoding="ascii")
    return 202, {}


def consume(purpose,me=None):
    digest=hashlib.sha256(data["code"].encode()).digest()
    row=one("SELECT user FROM mail_codes WHERE purpose=? AND digest=? AND expires>?",
            purpose,digest,now)
    if not row or (me is not None and me!=row["user"]):
        return 400, {}
    run("DELETE FROM mail_codes WHERE digest=?",digest)
    if purpose=="reset":
        set_password(row["user"])
    else:
        run("UPDATE users SET verified=1 WHERE id=?",me)
    return 200, {}


def preferences(me):
    if action=="profile":
        run("UPDATE users SET nickname=? WHERE id=?",data["nickname"],me)
        return 200, {}
    if action=="others":
        run("DELETE FROM sessions WHERE user=? AND digest<>?",me,sid)
        return 200, {}
    if action in ("sendVerification","verify"):
        if not is_test:
            return 503, {}
        if throttle(action+me,4 if action=="sendVerification" else 10,900):
            return 429, {}
        if action=="verify":
            return consume("verify",me)
        return issue(one("SELECT id,verified FROM users WHERE id=?",me),"verify")
    if throttle("reauth:"+me,8,900):
        return 429, {}
    row=one("SELECT salt,digest FROM users WHERE id=?",me)
    if not hmac.compare_digest(row["digest"],password_hash(data["password"],row["salt"])):
        return 403, {}
    if action=="password":
        if data["newPassword"]==data["password"]:
            return 400, {}
        set_password(me)
        return 200, {}
    if action=="closeAccount" and data.get("confirm")=="注销账户":
        run("DELETE FROM trips WHERE owner=?",me)
        run("DELETE FROM users WHERE id=?",me)
        return 200, {}
    return 400, {}


def auth():
    email = data["email"]
    if throttle("auth-ip"+q["ip"], 30, 900) or throttle("auth:"+email, 8, 900):
        return 429, {}
    db.commit()
    row = one("SELECT * FROM users WHERE email=?", email)
    salt = row["salt"] if row else secrets.token_bytes(24)
    digest=password_hash(data["password"],salt)
    db.execute("BEGIN IMMEDIATE")
    if action == "register":
        run("INSERT OR IGNORE INTO users(id,email,salt,digest,created) VALUES (?,?,?,?,?)",uid(),email,salt,digest,now)
        return 202, {}
    if not hmac.compare_digest(digest, row["digest"] if row else bytes(64)) or not row:
        return 401, {}
    if not one("SELECT id FROM users WHERE id=? AND digest=?",row["id"],digest):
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
    for table in ("limits","sessions","invitations","mail_codes"):
        run("DELETE FROM "+table+" WHERE expires<=?",now)
    if action=="health":
        return 200, {"ok":True}
    if action in ("recover","reset"):
        if not is_test:
            return 503, {}
        if throttle("recovery-ip:"+q["ip"],20,900):
            return 429, {}
        if action=="recover":
            if throttle("recover:"+data["email"],4,900):
                return 429, {}
            return issue(one("SELECT id,verified FROM users WHERE email=?",data["email"]),"reset")
        return consume("reset")
    if action in ("register","login"):
        return auth()
    who=one("""SELECT u.id,u.email,u.nickname,u.verified,u.created FROM users u JOIN sessions s ON s.user=u.id
               WHERE s.digest=? AND s.expires>?""",sid,now)
    if not who:
        return 401, {}
    if action=="pageAccess":
        return 200, {}
    me=who["id"]
    if action=="logout":
        run("DELETE FROM sessions WHERE digest=?",sid)
        return 200, {}
    if action=="export" and data.get("account")!=me:
        return 403, {}
    if action in ("state","export"):
        trips=run("""SELECT t.*,CASE WHEN owner=? THEN 'owner' ELSE m.role END AS access
                   FROM trips t LEFT JOIN members m ON m.trip=t.id AND m.user=?
                   WHERE owner=? OR m.user=? ORDER BY modified DESC,t.rowid DESC""",me,me,me,me)
        invites=run("SELECT id,role,expires FROM invitations WHERE recipient=?",me)
        return 200,dict(account=dict(who),devices=one("SELECT count(*) FROM sessions WHERE user=?",me)[0],trips=[read_trip(t) for t in trips],
                        invites=[dict(x) for x in invites])
    if data.get("account")!=me:
        return 403, {}
    if action in ("password","others","sendVerification","verify","profile","closeAccount"):
        return preferences(me)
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
