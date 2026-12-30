"""Disposable hosted-runner test. Never read real credentials or dump HTTP bodies."""
import concurrent.futures
import http.client
import json
import os
from pathlib import Path
import secrets
import subprocess
import threading
import time

origin = "https://journey-ci.invalid"
project = os.environ["COMPOSE_PROJECT_NAME"]
assert os.environ["PUBLIC_ORIGIN"] == origin
assert os.environ["GITHUB_ACTIONS"] == "true"
assert project == "journey-ci-" + os.environ["GITHUB_RUN_ID"] + "-" + os.environ["GITHUB_RUN_ATTEMPT"]


def docker(*args, payload=None):
    return subprocess.check_output(["docker", *args], text=True, input=payload).strip()


def compose(*args, payload=None):
    return docker("compose", *args, payload=payload)


def web(path, data=None, cookie="", expected=200, host="journey-ci.invalid"):
    client = http.client.HTTPConnection("127.0.0.1", 4180, timeout=20)
    try:
        client.request("POST" if data is not None else "GET", path,
                       json.dumps(data) if data is not None else None,
                       {"Host": host, "Origin": origin, "Content-Type": "application/json",
                        "X-Journey": "1", "Cookie": cookie})
        res = client.getresponse()
        body = res.read()
        assert res.status == expected, (path, res.status, expected)
        if path == "/api/login":
            value = res.getheader("Set-Cookie")
            assert all(x in value for x in ("__Host-journey=", "Secure", "HttpOnly", "SameSite=Strict"))
            return value.split(";")[0]
        if expected == 200 and path != "/":
            return json.loads(body)
        return body
    finally:
        client.close()


def up():
    compose("up", "-d", "--no-build", "--force-recreate", "--wait", "--wait-timeout", "100", "journey")
    cid = compose("ps", "-q", "journey")
    info = json.loads(docker("inspect", cid))[0]
    assert info["State"]["Health"]["Status"] == "healthy"
    assert info["HostConfig"]["ReadonlyRootfs"]
    config = info["HostConfig"]
    assert config["Memory"] == 2**30
    assert config["NanoCpus"] == 10**9 and config["PidsLimit"] == 64
    rotation = config["LogConfig"]
    assert rotation["Type"] == "local"
    assert rotation["Config"]["max-size"] == "5m" and rotation["Config"]["max-file"] == "3"
    print("Limits: CPU=1 PIDs=64 local logs=5m x 3")
    assert info["NetworkSettings"]["Ports"]["4173/tcp"][0]["HostIp"] == "127.0.0.1"
    assert info["RestartCount"] == 0
    assert web("/healthz") == {"ok": True}
    pid = info["State"]["Pid"]
    line = next(x for x in Path(f"/proc/{pid}/cgroup").read_text().splitlines() if x.startswith("0::/"))
    group = Path("/sys/fs/cgroup") / line[4:]
    assert int((group / "memory.max").read_text()) == 2**30
    assert "oom_kill 0" in (group / "memory.events").read_text().splitlines()
    print("Container", cid[:12], "log driver", info["HostConfig"]["LogConfig"]["Type"], "memory.max=1024 MiB")
    return cid, group


def report(group, label):
    time.sleep(0.3)
    current, peak = [int((group / ("memory." + k)).read_text()) / 2**20 for k in ("current", "peak")]
    print(f"{label} current={current:.1f} MiB peak={peak:.1f} MiB")
    assert 0 < current <= peak <= 1024
    assert "oom_kill 0" in (group / "memory.events").read_text().splitlines()


def logs(cid):
    lines = docker("logs", cid).splitlines()
    events = [json.loads(line) for line in lines if line.startswith("{")]
    assert events and all(set(e) == {"event","status","ms"} for e in events)
    assert not any(x in line for line in lines for x in ("@example.invalid", "__Host-", "CI fixture"))
    print("Checked structured log entries", len(events))


assert not docker("volume", "ls", "-q", "--filter", "label=com.docker.compose.project=" + project)
first, group = up()
report(group, "Initial health")
print(compose("exec", "-T", "journey", "sh", "-c",
              "node --version; python3 --version; id -u; stat -c '%u:%g %a %n' private/production private/production/travel.sqlite3"))
assert compose("exec", "-T", "journey", "id", "-u") != "0"
assert b'gate.js' in web("/") and b'app.js' not in web("/")
web("/healthz", host="wrong.invalid", expected=403)
web("/app.js", expected=401)
web("/api/state", {}, expected=401)
assert not web("/capabilities")["registration"]
people = [dict(email=f"user{i}@example.invalid", password=secrets.token_hex(24)) for i in range(2)]
web("/api/register", people[0], expected=403)
for person in people:
    seed = dict(action="register", data=person, session="", ip="fixture")
    result = compose("exec", "-T", "journey", "python3", "-I", "-X", "utf8", "store.py", "local",
                     payload=json.dumps(seed))
    assert json.loads(result)[0] == 202
cookie = web("/api/login", people[0])
account = web("/api/state", {}, cookie)["account"]["id"]
plan = dict(title="CI fixture", memo="", budget="", items=[])
trip = web("/api/create", dict(account=account, plan=plan), cookie)["id"]
report(group, "Seed and single login")
probe = Path("ci/volume_probe.py").read_text()
print(compose("exec", "-T", "journey", "python3", "-", payload=probe))
logs(first)
# Recreate the previously observed 0755/0644 layout only in this disposable project.
compose("stop", "journey")
compose("run", "--rm", "--no-deps", "-T", "journey", "sh", "-ec",
        "chmod 755 private/production; chmod 644 private/production/travel.sqlite3")
second, group = up()
assert first != second
report(group, "Recreated health")
barrier = threading.Barrier(2, timeout=10)


def login(person):
    barrier.wait()
    return web("/api/login", person)


with concurrent.futures.ThreadPoolExecutor(2) as pool:
    a, b = pool.map(login, people)
report(group, "Concurrent two logins")
assert web("/api/state", {}, a)["trips"][0]["id"] == trip
assert not web("/api/state", {}, b)["trips"]
print(compose("exec", "-T", "journey", "python3", "-", payload=probe))
logs(second)
print("PASS: restricted gate, auth, persistence, isolation and resource limits")
