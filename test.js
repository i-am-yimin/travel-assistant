import { amount, split } from "./ledger.js";
import { validate } from "./model.js";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { delay, example } from "./model.js";
assert.equal(delay(example.items, 15)[2].time, "16:00");
assert.throws(() => delay(example.items, 240));
import { mkdir } from "node:fs/promises";
await mkdir("private", { recursive: true });
assert.equal(amount("0.10") + amount("0.20"), 30);
assert.throws(() => amount("1.234"));
assert.throws(() => amount("-1"));
assert.equal(validate(example).expenses.length, 0);
assert.equal(split(100, 3), "1 人各 ¥0.34，2 人各 ¥0.33");
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage({ permissions: [] });
  page.on("dialog", (d) => d.dismiss());
  page.setDefaultTimeout(4500);
  page.on("pageerror", (e) => console.error(e));
  await page.goto("http://127.0.0.1:4173/");
  await page.waitForSelector(".hero");
  for (const width of [1280, 375, 320]) {
    await page.setViewportSize({ width, height: 850 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.waitForTimeout(150);
    await page.screenshot({ path: "private/" + width + ".png" });
  }
  const click = (s) => page.click(s),
    fill = (name, value) => page.fill("[name=" + name + "]", value);
  await click("#locate");
  await page.getByText(/定位不可用/).waitFor();

  await page.evaluate(() => {
    window.calls = 0;
    window.clears = 0;
    Object.defineProperty(navigator, "geolocation", {
      value: {
        watchPosition(success) {
          window.emitPosition = success;
          return window.calls++;
        },
        clearWatch() {
          window.clears++;
        },
      },
    });
  });
  await click("#locate");
  await page.evaluate(() =>
    window.emitPosition({
      coords: { latitude: 0, longitude: 0, accuracy: 200 },
      timestamp: Date.now(),
    }),
  );
  assert.match(await page.innerText("#geo"), /精度低/);
  await click("#pause");
  await page.evaluate(() =>
    window.emitPosition({
      coords: { latitude: 0, longitude: 0, accuracy: 2 },
      timestamp: Date.now(),
    }),
  );
  assert.match(await page.innerText("#geo"), /暂停/);
  await click("#locate");
  await click("#locate");
  await click("#locate");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  assert.equal(await page.evaluate(() => window.clears), 3);
  await click("#locate");
  await click("#create");
  await fill("title", "测试旅行");
  await click("form .active");
  assert.equal(await page.evaluate(() => window.clears), 4);
  for (const time of ["09:00", "10:00"]) {
    await click("#add");
    await fill("time", time);
    await fill("place", "杭州 & 西湖");
    if (time === "10:00") await click("[name=fixed]");
    await click("form .active");
  }
  await page.reload();
  await page.waitForSelector(".hero a");
  assert.equal(
    new URL(await page.getAttribute(".hero a", "href")).searchParams.get(
      "keyword",
    ),
    "杭州 & 西湖",
  );
  await page
    .context()
    .route("https://uri.amap.com/**", (route) =>
      route.fulfill({ body: "Map test" }),
    );
  const popup = page.waitForEvent("popup");
  await click(".hero a");
  const map = await popup;
  await map.waitForLoadState();
  assert.equal(new URL(map.url()).hostname, "uri.amap.com");
  await map.close();

  await click("#start");
  await click('g[data-id="1"]');
  assert.match(await page.innerText("#details"), /10:00/);

  await click('[data-map="fun"]');
  assert.match(await page.innerText("#details"), /10:00/);
  await click('[data-map="road"]');
  assert.match(await page.innerText("#details"), /10:00/);
  await click('[data-map="line"]');
  assert.match(await page.innerText("#details"), /10:00/);
  await click("#plus");
  await click("#fit");
  await click("#start");
  await page.route("https://webapi.amap.com/**", (r) => r.abort());
  await click('[data-map="road"]');
  await click("#provider");
  await fill("key", "test");
  await fill("secret", "test");
  await click("form .active");
  await page.getByText(/加载失败/).waitFor();
  await click("#provider");

  await page.unroute("https://webapi.amap.com/**");
  await page.route("https://webapi.amap.com/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
window.AMap={
Map:class {setFitView(){} setZoomAndCenter(){}},
PlaceSearch:class {search(name,cb){cb('complete',{poiList:{pois:[{name,location:{}}]}})}},
Marker:class {on(type,cb){cb()} getPosition(){return {}}},
Polyline:class {}
}
`,
    }),
  );
  await click("#provider");
  await fill("key", "test");
  await fill("secret", "test");
  await click("form .active");
  await page.getByText(/已匹配 2/).waitFor();
  assert.match(await page.innerText("#details"), /10:00/);
  await click("#provider");
  await page.route("https://geocoding-api.open-meteo.com/**", (r) => r.abort());
  await click("#weather");
  await fill("city", "Tokyo");
  await click("#query");
  await page.getByText(/查询失败/).waitFor();
  await fill("temp", "15");
  await fill("wind", "22");
  await fill("rain", "60");
  await click("form .active");
  await page.getByText(/有降雨风险/).waitFor();
  await click("#delay");
  await click("form .active");
  assert.deepEqual(await page.locator("time").allTextContents(), [
    "09:15",
    "10:00",
  ]);
  await click("[data-act=完成]");
  await click("[data-act=跳过]");
  await click('[data-reset="0"]');
  await click('[data-reset="1"]');
  await click('[data-edit="0"]');
  await fill("time", "09:25");
  await page.selectOption("[name=mode]", "地铁");
  await fill("duration", "25");
  await fill("wait", "15");
  await click("form .active");
  assert.match(await page.innerText("#row0"), /超出 5 分钟/);
  await click("#risks");
  await click("#close");

  for (const value of ["0.10", "0.20"]) {
    await click("#quick");
    await fill("amount", value);
    await click("form .active");
  }
  await page.reload();
  await click("#book");
  assert.match(await page.innerText(".billTotal"), /0.30/);
  await click("#limit");
  await fill("limit", "10");
  await click("form .active");
  await click("#book");
  assert.match(await page.innerText(".billTotal"), /9.70/);
  await click('[data-bill="0"]');
  await fill("amount", "1.00");
  await fill("people", "3");
  await click("form .active");
  await click("#book");
  assert.match(await page.innerText("form"), /0.34/);
  await click('[data-bill="0"]');
  await click("#deleteBill");
  await click("#cancel");
  await click("#library");
  await click('[data-trip="0"]');
  assert.match(await page.innerText("#book"), /0.00/);
  await click("#library");
  await click('[data-trip="1"]');
  const download = page.waitForEvent("download");
  await click("#exporter");
  const path = await (await download).path();
  await page.setInputFiles("[type=file]", path);
  await page.waitForFunction(
    () => document.querySelectorAll("#plans option").length === 3,
  );
  assert.equal(await page.textContent("time"), "09:25");
  await click("#book");
  assert.match(await page.innerText(".billTotal"), /1.20/);
  await click('[data-bill="0"]');
  page.removeAllListeners("dialog");
  page.once("dialog", (d) => d.accept());
  await click("#deleteBill");
  await click("#book");
  assert.match(await page.innerText(".billTotal"), /0.20/);
  console.log("Edge tests passed");
} finally {
  await browser.close();
}
