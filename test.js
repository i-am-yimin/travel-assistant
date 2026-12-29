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
  await page.waitForSelector("#home");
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

  await click("#check");
  await page.check("form input[type=checkbox]");
  await click("form .active");
  assert.match(await page.textContent("#check"), /1\/5/);
  const txt = page.waitForEvent("download");
  await click("#offline");
  const file = await txt;
  assert.equal(file.suggestedFilename(), "itinerary.txt");
  const itinerary = await (
    await import("node:fs/promises")
  ).readFile(await file.path(), "utf8");
  assert(itinerary.includes("北京时间"));
  assert(!itinerary.includes("expenses"));
  await click("#review");
  await click("#close");
  await click("#start");
  for (const width of [1280, 375, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await page.waitForTimeout(90);
    for (const style of ["line", "fun", "road"]) {
      await click('[data-map="' + style + '"]');
      if (style === "fun") await click("#theme");
      await page.screenshot({ path: "private/" + style + width + ".png" });
      if (style === "fun") await click("#theme");
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    await click('[data-map="line"]');
    await click('.dock [data-view="plan"]');
    await page.screenshot({ path: "private/plan" + width + ".png" });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    assert(
      await page.evaluate(
        () => scrollY > 0 || document.body.scrollHeight <= innerHeight,
      ),
    );
    await click('.dock [data-view="trip"]');
  }
  await page.locator('[data-map="line"]').focus();
  await page.keyboard.press("Tab");
  assert(
    await page
      .locator('[data-map="fun"]')
      .evaluate((el) => el.matches(":focus-visible")),
  );
  await page.keyboard.press("Enter");
  await click('[data-map="line"]');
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
  await click('.dock [data-view="home"]');
  await click("#create");
  await fill("title", "测试旅行");
  await click("form .active");
  assert.equal(await page.evaluate(() => window.clears), 4);
  for (const time of ["09:00", "10:00"]) {
    await click("#add");
    await fill("time", time);
    await fill("place", "杭州 & 西湖");
    await click(".arrivalEdit summary");
    await fill("entrance", "示例北门");
    await fill("arrivalNote", "不外发");
    if (time === "10:00") await click("[name=fixed]");
    await click("form .active");
  }
  await click('.dock [data-view="trip"]');
  await click("#locate");
  await click("#library");
  await click('[data-trip="0"]');
  assert.equal(await page.evaluate(() => window.clears), 5);
  await click("#library");
  await click('[data-trip="1"]');
  await click("#start");
  await click("#locate");
  await page.evaluate(() =>
    window.emitPosition({
      coords: { latitude: 0, longitude: 0, accuracy: 5 },
      timestamp: Date.now() - 61000,
    }),
  );
  assert.match(await page.innerText("#geo"), /过期/);
  await page.reload();
  await click("#start");
  await click(".hero [data-nav]");
  assert.equal(
    new URL(
      await page.getAttribute("#handoff a.active", "href"),
    ).searchParams.get("keyword"),
    "杭州 & 西湖 示例北门",
  );
  await page
    .context()
    .route("https://uri.amap.com/**", (route) =>
      route.fulfill({ body: "Map test" }),
    );
  const popup = page.waitForEvent("popup");
  await click("#handoff a.active");
  const map = await popup;
  await map.waitForLoadState();
  assert.equal(new URL(map.url()).hostname, "uri.amap.com");
  await map.close();
  await click("#backTrip");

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
  await page.route("https://webapi.amap.com/**", (r) => r.abort());
  await click('[data-map="road"]');
  await click("#provider");
  await fill("key", "test");
  await click("#cancel");
  await page.waitForFunction(() => !document.querySelector("[name=key]").value);
  await click("#provider");
  await fill("key", "test");
  await fill("secret", "test");
  await click("form .active");
  await page.getByText(/加载失败/).waitFor();
  await click("#provider");

  await page.unroute("https://webapi.amap.com/**");
  page.removeAllListeners("dialog");
  page.on("dialog", (d) => d.accept());
  await page.route("https://webapi.amap.com/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
window.AMap={
Map:class {setFitView(){} setZoomAndCenter(){}},
PlaceSearch:class {search(name,cb){cb('complete',{poiList:{pois:[{name,location:{lng:121.287689,lat:31.234527}}]}})}},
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
  await click(".hero [data-nav]");
  const marker = new URL(await page.getAttribute("#handoff a.active", "href"));
  assert.equal(marker.pathname, "/marker");
  assert.equal(marker.searchParams.get("name"), "杭州 & 西湖 示例北门");
  assert.equal(marker.searchParams.get("position"), "121.287689,31.234527");
  assert.equal(
    new URL(
      await page.getAttribute("#handoff a:last-child", "href"),
    ).searchParams.get("callnative"),
    "0",
  );
  await click("#backTrip");
  page.removeAllListeners("dialog");
  page.on("dialog", (d) => d.dismiss());
  assert.match(await page.innerText("#details"), /10:00/);
  await click("#provider");
  await page.route("https://geocoding-api.open-meteo.com/**", (r) => r.abort());
  await click('.dock [data-view="plan"]');
  await click("#weather");
  await fill("city", "Tokyo");
  await click("#query");
  await page.getByText(/查询失败/).waitFor();
  await fill("temp", "15");
  await fill("wind", "22");
  await fill("rain", "60");
  await click("form .active");
  await page.getByText(/有降雨风险/).waitFor();

  await click("#adjust");
  await click('[data-case="累了"]');
  await click("form .active");
  assert.equal(await page.textContent("time"), "09:25");
  await click("#undo");
  assert.equal(await page.textContent("time"), "09:00");
  await click("#delay");
  await click("form .active");
  assert.deepEqual(await page.locator("time").allTextContents(), [
    "09:15",
    "10:00",
  ]);
  await click('.dock [data-view="trip"]');
  await click("[data-act=完成]");
  await click("[data-act=跳过]");
  assert.match(await page.innerText("form"), /保留关键站点/);
  await click("#backTrip");
  await click('.dock [data-view="plan"]');
  await click('[data-reset="0"]');

  await click('[data-edit="0"]');
  await fill("time", "09:25");
  await page.selectOption("[name=mode]", "地铁");
  await fill("duration", "25");
  await fill("wait", "15");
  await click("form .active");
  assert.match(await page.innerText("#row0"), /超出 5 分钟/);
  await click("#adjust");
  await click('[data-case="晚点"]');
  assert(await page.isDisabled("form .active"));
  await click("#cancel");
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
  assert.match(await page.textContent("#book"), /0.00/);
  await click("#library");
  await click('[data-trip="1"]');
  await click('.dock [data-view="plan"]');
  const download = page.waitForEvent("download");
  await click("#exporter");
  const path = await (await download).path();
  await page.setInputFiles("[type=file]", path);
  await page.waitForFunction(
    () => document.querySelectorAll("#plans option").length === 3,
  );
  assert.equal(await page.textContent("time"), "09:25");
  await click("#review");
  assert.match(await page.innerText("form"), /1\.20/);
  await click("#close");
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
