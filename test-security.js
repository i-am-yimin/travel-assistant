import assert from "node:assert/strict";
import { spawn, execFileSync, spawnSync } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { example } from "./model.js";

const run = randomUUID(),
  root = "private/tests/" + run + "/",
  db = root + "travel.sqlite3";
mkdirSync(root, { recursive: true });
const sql = (script, file = db) =>
  execFileSync(
    "python",
    [
      "-I",
      "-c",
      "import sqlite3,sys,pathlib; db=sqlite3.connect(sys.argv[1]);" +
        script +
        ";db.commit()",
      file,
    ],
    { windowsHide: true },
  );
sql(
  "db.executescript(pathlib.Path('schema.sql').read_text(encoding='utf-8-sig'));assert db.execute('pragma user_version').fetchone()[0]==1",
);
const origin = "http://127.0.0.1:4275";
const server = spawn(process.execPath, ["server.js"], {
  env: { ...process.env, NODE_ENV: "test", PORT: "4275", TRAVEL_TEST: run },
  windowsHide: true,
});
let browser;
try {
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("test port unavailable");
    }),
  ]);
  const probe = await fetch(origin + "/healthz");
  assert.equal(probe.status, 200);
  assert.equal(probe.headers.get("x-content-type-options"), "nosniff");
  sql("assert db.execute('pragma user_version').fetchone()[0]==2");
  const email = "security@example.invalid",
    password = randomUUID(),
    newPassword = randomUUID(),
    finalPassword = randomUUID();
  async function post(action, data = {}, cookie = "", expected = 200) {
    const r = await fetch(origin + "/api/" + action, {
      method: "POST",
      headers: {
        Origin: origin,
        "X-Journey": "1",
        "Content-Type": "application/json",
        Cookie: cookie,
      },
      body: JSON.stringify(data),
    });
    assert.equal(r.status, expected, action + " received " + r.status);
    return {
      body: await r.json(),
      cookie: r.headers.get("set-cookie")?.split(";")[0],
    };
  }
  await post("register", { email, password }, "", 202);
  const first = (await post("login", { email, password })).cookie;
  const account = (await post("state", {}, first)).body.account.id;
  const mail = (purpose) =>
    readFileSync(root + account + "-" + purpose + ".txt", "utf8");
  await post("profile", { account, nickname: "a".repeat(41) }, first, 400);
  await post("profile", { account, nickname: "x".repeat(2097152) }, first, 413);
  await post("sendVerification", { account }, first, 202);
  const stale = mail("verify");
  sql('db.execute("UPDATE mail_codes SET expires=0")');
  await post("verify", { account, code: stale }, first, 400);
  await post("recover", { email: "nobody@example.invalid" }, "", 202);
  await post("recover", { email }, "", 202);
  const unused = mail("reset");
  await post("verify", { account, code: unused }, first, 400);
  await post(
    "password",
    { account, password: randomUUID(), newPassword },
    first,
    403,
  );
  await post("closeAccount", { account, password, confirm: "no" }, first, 400);
  await post(
    "closeAccount",
    { account, password: randomUUID(), confirm: "注销账户" },
    first,
    403,
  );
  await post("create", { account, plan: example }, first);
  browser = await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage({ viewport: { width: 375, height: 850 } });
  page.setDefaultTimeout(9000);
  const click = (s) => page.click(s),
    fill = (n, v) => page.fill("[name=" + n + "]", v);
  const guest = () =>
    page
      .locator(".access")
      .getByText(/访客体验/)
      .waitFor();
  async function login(value) {
    await click("#identity");
    await fill("email", email);
    await fill("password", value);
    await click("form .active");
    await page.waitForSelector("#manageTrip");
  }
  await page.goto(origin);
  await login(password);
  await click("#identity");
  await click("#settings");
  await fill("nickname", "<b>行者</b>");
  await click("#saveProfile");
  await page.getByText("<b>行者</b>", { exact: true }).waitFor();
  await click("#settings");
  await click("#sendVerify");
  await page.waitForSelector("[name=code]");
  const code = mail("verify");
  await fill("code", code);
  await click("form .active");
  await page.getByText(/邮箱已验证/).waitFor();
  await post("verify", { account, code }, first, 400);
  assert.equal((await post("state", {}, first)).body.account.verified, 1);
  await click("#settings");
  await page.screenshot({ path: "private/settings375.png" });
  const downloaded = page.waitForEvent("download");
  await click("#archive");
  const download = await downloaded;
  assert(download);
  const archive = readFileSync(await download.path(), "utf8");
  assert(!/digest|password|salt|session|mail_codes/.test(archive));
  assert.equal(JSON.parse(archive).trips.length, 1);
  await click("#endOthers");
  await page.getByText("其他会话已撤销。").waitFor();
  await post("state", {}, first, 401);
  await click("#changePassword");
  await fill("password", password);
  await fill("newPassword", newPassword);
  await click("form .active");
  await guest();
  await post("login", { email, password }, "", 401);
  await post("reset", { code: unused, newPassword: finalPassword }, "", 400);
  const other = (await post("login", { email, password: newPassword })).cookie;
  await click("#identity");
  await click("#recover");
  await fill("email", email);
  await click("form .active");
  await page.waitForSelector("[name=code]");
  const reset = mail("reset");
  await fill("code", reset);
  await fill("newPassword", finalPassword);
  await click("form .active");
  await page.getByText(/密码已重置/).waitFor();
  await post("reset", { code: reset, newPassword }, "", 400);
  await post("state", {}, other, 401);
  await click("#dismiss");
  await login(finalPassword);
  for (const [action, from, to] of [
    ["backup", db, root + "copy.sqlite3"],
    ["restore", root + "copy.sqlite3", root + "restored.sqlite3"],
  ]) {
    execFileSync("python", ["-I", "backup.py", action, from, to]);
    assert.notEqual(
      spawnSync("python", ["-I", "backup.py", action, from, to]).status,
      0,
    );
  }
  sql(
    "assert db.execute('select count(*) from trips').fetchone()[0]==1;assert db.execute('select count(*) from sessions').fetchone()[0]==0",
    root + "restored.sqlite3",
  );
  await click("#identity");
  await click("#settings");
  await click("#closeAccount");
  await fill("password", finalPassword);
  await fill("confirm", "注销账户");
  await click("#confirmClose");
  await guest();
  sql(
    "assert all(db.execute('select count(*) from '+t).fetchone()[0]==0 for t in ['users','trips','sessions','expenses','mail_codes'])",
  );
  console.log(
    "Migration, profile, verification, reset, reauthentication, revocation, export, backup, restore and deletion passed",
  );
} finally {
  await browser?.close();
  server.kill();
}
