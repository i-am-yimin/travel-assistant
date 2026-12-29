import { spawn, execFileSync } from "node:child_process";
import { randomUUID, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, copyFileSync, readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import http from "node:http";
import https from "node:https";
import { chromium } from "playwright-core";
import { example } from "./model.js";
const cwd = "private/tests/" + randomUUID();
mkdirSync(cwd, { recursive: true });
const copy = readFileSync("Dockerfile", "utf8")
  .match(/^COPY (.*) \.\/$/m)[1]
  .split(" ");
const allowed = readFileSync(".dockerignore", "utf8").split(/\r?\n/);
for (const file of copy) {
  assert(allowed.includes("!" + file));
  assert(/^[\w.-]+$/.test(file));
  copyFileSync(file, cwd + "/" + file);
}
console.log("Isolated runtime bundle", cwd, copy.length);
const pem = execFileSync(
  process.env.OPENSSL || "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-subj",
    "/CN=127.0.0.1",
    "-addext",
    "subjectAltName=IP:127.0.0.1",
    "-days",
    "1",
    "-keyout",
    "-",
    "-out",
    "-",
  ],
  { stdio: ["ignore", "pipe", "ignore"] },
);
const proxy = https.createServer({ key: pem, cert: pem }, (req, res) => {
  const upstream = http.request(
    {
      hostname: "127.0.0.1",
      port: 4278,
      headers: req.headers,
      path: req.url,
      method: req.method,
    },
    (response) => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    },
  );
  upstream.on("error", () => res.writeHead(502).end());
  req.pipe(upstream);
});
let child, browser;
try {
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  const origin = "https://127.0.0.1:" + proxy.address().port;
  const env = {
    ...process.env,
    NODE_ENV: "production",
    PUBLIC_ORIGIN: origin,
    PORT: "4278",
    CONTAINER_NETWORK: "",
  };
  const password = randomBytes(24).toString("hex");
  const start = async () => {
    child = spawn(process.execPath, ["server.js"], {
      cwd,
      env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "inherit"],
    });
    await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => {
        throw Error("startup failed");
      }),
    ]);
  };
  const seed = (email) => {
    const r = execFileSync(
      env.PYTHON || "python",
      ["-I", "-X", "utf8", "store.py", "local"],
      {
        cwd,
        env,
        input: JSON.stringify({
          action: "register",
          session: "",
          ip: "console",
          data: { email, password },
        }),
      },
    );
    assert.equal(JSON.parse(r)[0], 202);
  };
  const first = "alpha@example.invalid",
    second = "beta@example.invalid";
  seed(first);
  seed(second);
  await start();
  browser = await chromium.launch({ channel: process.env.BROWSER || "msedge" });
  const page = await browser.newPage({
    ignoreHTTPSErrors: true,
    viewport: { width: 375, height: 812 },
  });
  page.setDefaultTimeout(9000);
  const api = async (action, data = {}, status = 200) => {
    const r = await page.request.post(origin + "/api/" + action, {
      data,
      headers: { Origin: origin, "X-Journey": "1" },
    });
    assert.equal(r.status(), status, action);
    return r.json();
  };
  const login = async (email) => {
    await page.goto(origin);
    await page.fill("[name=email]", email);
    await page.fill("[name=password]", password);
    await page.click("form button");
    await page.waitForSelector("#identity");
  };
  await page.goto(origin);
  assert(!(await page.locator("#library").count()));
  assert.equal((await page.request.get(origin + "/app.js")).status(), 401);
  assert.equal((await page.request.get(origin + "/shell.js")).status(), 404);
  assert.equal(
    (await (await page.request.get(origin + "/capabilities")).json())
      .registration,
    false,
  );
  await api("register", { email: first, password }, 403);
  await api("state", {}, 401);
  await api("members", {}, 401);
  await login(first);
  const cookie = (await page.context().cookies()).find(
    (x) => x.name === "__Host-journey",
  );
  assert(cookie?.secure && cookie.httpOnly && cookie.sameSite === "Strict");
  const account = (await api("state")).account.id;
  const trip = (await api("create", { account, plan: example })).id;
  child.kill();
  await once(child, "exit");
  await start();
  await page.reload();
  await page.waitForSelector("#start");
  assert.equal((await api("state")).trips[0].id, trip);
  await page.click("#start");
  await page.click("[data-map=road]");
  assert(await page.isHidden("#provider"));
  await page.click("#identity");
  await page.click("#logout");
  await page.waitForSelector("[name=email]");
  await api("state", {}, 401);
  await login(second);
  const b = await api("state");
  assert.equal(b.trips.length, 0);
  await api("read", { account: b.account.id, trip }, 404);
  console.log(
    "Local TLS, restricted UI/API, disabled registration, secure login, restart, logout, isolation passed",
  );
} finally {
  await browser?.close();
  child?.kill();
  proxy.close();
}
