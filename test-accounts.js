import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { example } from "./model.js";
const run = randomUUID();
const server = spawn(process.execPath, ["server.js"], {
  env: { ...process.env, PORT: "4274", NODE_ENV: "test", TRAVEL_TEST: run },
  windowsHide: true,
});
const origin = "http://127.0.0.1:4274";
let browser;
try {
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("test port unavailable");
    }),
  ]);
  const password = randomUUID();
  const headers = {
    "Content-Type": "application/json",
    Origin: origin,
    "X-Journey": "1",
  };
  async function request(cookie, action, data = {}, status = 200, custom = {}) {
    const r = await fetch(origin + "/api/" + action, {
      method: "POST",
      headers: { ...headers, Cookie: cookie, ...custom },
      body: JSON.stringify(data),
    });
    assert.equal(
      r.status,
      status,
      action + " expected " + status + " received " + r.status,
    );
    const raw = r.headers.get("set-cookie");
    if (raw) {
      assert.match(raw, /HttpOnly/);
      assert.match(raw, /SameSite=Strict/);
    }
    return { cookie: raw?.split(";")[0], body: await r.json() };
  }
  async function user(name) {
    const login = { email: name + "@example.invalid", password };
    await request("", "register", login, 202);
    await request("", "register", login, 202);
    const { cookie } = await request("", "login", login);
    const state = (await request(cookie, "state")).body;
    assert.equal(state.trips.length, 0);
    const id = state.account.id;
    return {
      cookie,
      id,
      login,
      api: async (action, data, status, over) =>
        (await request(cookie, action, { account: id, ...data }, status, over))
          .body,
    };
  }
  await request("", "state", {}, 401);
  assert.equal((await fetch(origin + "/seed")).status, 404);
  const a = await user("a"),
    b = await user("b"),
    c = await user("c");
  const plan = {
    ...example,
    checks: [0],
    expenses: [
      {
        date: "2027-05-01",
        time: "10:00",
        category: "交通",
        cents: 1200,
        memo: "",
        payer: "test",
        place: "",
        people: 2,
      },
    ],
  };
  const trip = (await a.api("create", { plan })).id;
  const ref = { trip };
  await a.api("read", ref, 403, { Origin: "https://example.invalid" });
  await a.api("delete", { trip, version: 1 }, 403, { "X-Journey": "" });
  await b.api("read", ref, 404);
  await b.api("save", { trip, version: 1, plan }, 404);
  await b.api("members", ref, 404);
  await b.api("read", { trip, account: a.id }, 403);
  await a.api("invite", { trip, person: b.id, role: "owner" }, 400);
  await a.api("role", { trip, person: a.id, role: "viewer" }, 400);
  await a.api("remove", { trip, person: a.id }, 400);
  async function invitation() {
    await a.api("invite", { trip, person: b.id, role: "viewer" }, 202);
    return (await b.api("state")).invites[0].id;
  }
  let invite = await invitation();
  await c.api("accept", { invite }, 404);
  await a.api("revoke", { trip, invite });
  await b.api("accept", { invite }, 404);
  invite = await invitation();
  execFileSync("python", [
    "-I",
    "-c",
    "import sqlite3,sys; db=sqlite3.connect(sys.argv[1]);db.execute('UPDATE invitations SET expires=0');db.commit()",
    "private/tests/" + run + "/travel.sqlite3",
  ]);
  await b.api("accept", { invite }, 404);
  invite = await invitation();
  await b.api("accept", { invite });
  await b.api("accept", { invite }, 404);
  assert.equal((await b.api("read", ref)).plan.expenses[0].cents, 1200);
  await b.api("save", { trip, version: 1, plan, role: "owner" }, 403);
  await b.api(
    "save",
    {
      trip,
      version: 1,
      plan: {
        ...plan,
        items: plan.items.map((r, i) => ({ ...r, resume: i === 1 })),
      },
    },
    403,
  );
  await b.api("invite", { trip, person: c.id, role: "viewer" }, 403);
  await a.api("role", { trip, person: b.id, role: "editor" });
  await b.api("save", { trip, plan: { ...plan, checks: [2] }, version: 1 });
  await b.api("delete", { trip, version: 2 }, 403);
  await b.api("members", ref, 403);
  await a.api("save", { trip, plan, version: 1 }, 409);
  const device = (await request("", "login", a.login)).cookie;
  assert.deepEqual((await request(device, "state")).body.trips[0].plan.checks, [
    2,
  ]);
  await a.api("remove", { trip, person: b.id });
  await b.api("read", ref, 404);
  await a.api("delete", { trip, version: 2 });
  assert.equal((await request(device, "state")).body.trips.length, 0);
  await a.api("logout");
  await a.api("state", {}, 401);
  await request(
    "",
    "login",
    { email: "missing@example.invalid", password },
    401,
  );
  await request("", "login", { ...a.login, password: randomUUID() }, 401);
  console.log(
    "Session, isolation, roles, invitation lifecycle, conflicts passed",
  );
  browser = await chromium.launch({ channel: "msedge" });
  const context = await browser.newContext({
    viewport: { width: 375, height: 850 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  const click = (s) => page.click(s),
    fill = (name, val) => page.fill("[name=" + name + "]", val);
  await page.goto(origin);
  await click("#identity");
  await click("#swap");
  const email = "ui@example.invalid";
  await fill("email", email);
  await fill("password", password);
  await click("form .active");
  await page.getByText(/注册请求已处理/).waitFor();
  await fill("email", email);
  await fill("password", password);
  await click("form .active");
  await click("#begin");
  await fill("title", "账户测试旅行");
  await fill("city", "杭州");
  await click("form .active");
  await click("#add");
  await fill("place", "杭州站");
  await click(".arrivalEdit summary");
  await fill("entrance", "示例落客区");
  await fill("arrivalNote", "同伴集合");
  await click("form .active");
  await page.locator("#row0").waitFor();
  await click(".dock [data-view=home]");
  await click("#check");
  await page.check("form input[type=checkbox]");
  await click("form .active");
  await page.waitForFunction(() =>
    document.querySelector("#check")?.textContent.includes("1/5"),
  );
  await click("#start");
  await click("[data-map=fun]");
  await click("#pocket");
  await click("#prepare");
  await page.waitForFunction(
    () =>
      document.querySelector("#prepared")?.textContent.includes("已准备好") &&
      navigator.serviceWorker.controller,
  );
  await click("#backTrip");
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector("#retry");
  assert(!(await page.content()).includes("示例落客区"));
  assert(
    !(await page.evaluate(() => JSON.stringify(sessionStorage))).includes(
      "账户测试旅行",
    ),
  );
  await context.setOffline(false);
  await click("#retry");
  await page.waitForSelector(".hero h2");
  assert.match(await page.innerText(".hero"), /示例落客区/);

  await click("[data-act=完成]");
  await page.getByText("行程已处理完毕", { exact: false }).first().waitFor();
  await page.route("**/api/save", (r) => r.abort(), { times: 1 });
  await click("#quick");
  await fill("amount", "0.25");
  await click("form .active");
  const backup = page.waitForEvent("download");
  assert(await page.isVisible("#retrySave"));
  await click("#draft");
  const draft = JSON.parse(
    (await import("node:fs")).readFileSync(await (await backup).path(), "utf8"),
  );
  assert.equal(draft.expenses[0].cents, 25);
  await click("#retrySave");
  await page.waitForFunction(() =>
    document.querySelector("#book")?.textContent.includes("0.25"),
  );
  await click("#quick");
  await fill("amount", "1.00");
  await click("form .active");
  await page.waitForFunction(() =>
    document.querySelector("#book")?.textContent.includes("1.25"),
  );
  await page.reload();
  await click("#review");
  assert.match(await page.innerText("form"), /1\.25/);
  await click("#close");
  await click("#manageTrip");
  await fill("person", b.id);
  await click("form .active");
  await page.locator("[data-revoke]").waitFor();
  const uiInvite = (await b.api("state")).invites[0];
  assert(uiInvite.id);
  const second = await browser.newPage({
    viewport: { width: 320, height: 760 },
  });
  await second.goto(origin);
  await second.click("#identity");
  await second.fill("[name=email]", b.login.email);
  await second.fill("[name=password]", password);
  await second.click("form .active");
  await second.waitForSelector("#begin", { timeout: 8000 });
  await second.click("#identity");
  await second.click("[data-accept]");
  await second.getByText(/查看者 · 本机账户/).waitFor({ timeout: 7000 });
  await second.click(".dock [data-view=plan]");
  assert.equal(await second.locator("#add").isVisible(), false);
  assert.equal(await second.locator("[data-resume]").count(), 0);
  assert.match(await second.innerText("#row0"), /示例落客区/);
  assert(await second.isHidden("[data-edit]"));
  await second.click("#book");
  assert.match(await second.innerText("form"), /1\.25/);
  await click("#dismiss");
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({ path: "private/account" + width + ".png" });
  }
  await click("#identity");
  const peer = await page.context().newPage();
  await peer.goto(origin);
  await peer.waitForSelector("#start");
  await peer.click(".dock [data-view=plan]");
  await peer.click("#row0 [data-nav]");
  assert.equal(
    await peer.inputValue("textarea[aria-label=目的地]"),
    "杭州站 示例落客区",
  );
  await click("#logout");
  await peer.getByText(/访客体验 ·/).waitFor({ timeout: 8000 });
  assert(!(await peer.content()).includes("账户测试旅行"));
  await peer.close();
  await page.getByText(/访客体验 ·/).waitFor();
  assert(
    !(await page.evaluate(() =>
      JSON.stringify(localStorage).includes("账户测试旅行"),
    )),
  );
  assert.deepEqual(errors, []);
  for (let i = 0; i < 8; i++)
    await request(
      "",
      "login",
      { email: "rate@example.invalid", password },
      401,
    );
  await request("", "login", { email: "rate@example.invalid", password }, 429);
  console.log(
    "Account UI, viewer, reload, guest separation, throttling passed",
  );
} finally {
  await browser?.close();
  server.kill();
}
