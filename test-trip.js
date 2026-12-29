import { chromium } from "playwright-core";
import { strict as assert } from "node:assert";
import { validate, delay, timing, upcoming } from "./model.js";
const items = [
  ["10:00", "早市", "步行", "15"],
  ["14:00", "湖边茶座", "可缩短休息", "30"],
  ["14:30", "城市展览馆", "步行", "30"],
  ["15:00", "中央车站", "候车", "20", "到站"],
  ["15:20", "返程列车", "铁路", "35", "发车"],
  ["16:00", "旅店", "步行", "", "到最终目的地"],
].map(([time, place, mode, duration, deadline], i) => ({
  date: "2028-05-20",
  time,
  place,
  note: "",
  mode,
  duration,
  deadline,
  fixed: !!deadline,
  must: i === 2,
  returnTrip: i === 4,
  state: "",
}));
Object.assign(items[1], {
  city: "示例市",
  address: "湖畔路 1 号",
  entrance: "西门 & B 口",
  arrivalNote: "等同伴集合",
});
const target = "示例市 湖边茶座 湖畔路 1 号 西门 & B 口";
const sample = validate({ title: "湖畔行", memo: "", budget: "", items });
for (const entrance of [42, "长".repeat(65)])
  assert.throws(
    () => validate({ ...sample, items: [{ ...items[1], entrance }] }),
    /入口/,
  );
const before = structuredClone(sample);
const resumed = structuredClone(sample.items);
resumed[1].resume = true;
assert.equal(timing(resumed).value, "14:00");
assert.equal(timing(resumed.slice(4)).value, "15:20");
const preview = delay(resumed, 20);
assert.equal(preview[0].state, "");
assert.equal(preview[0].time, "10:00");
assert.equal(preview[1].duration, "10");
assert.deepEqual(preview.slice(2), resumed.slice(2));
assert.equal(timing(preview).value, "14:20");
assert.throws(() => delay(resumed, 28), /冲突/);
assert.throws(
  () =>
    delay(
      resumed.map((x, i) => ({ ...x, must: i === 1 })),
      10,
    ),
  /冲突/,
);
assert.throws(
  () =>
    delay(
      resumed.map((x, i) => (i === 4 ? { ...x, duration: "60" } : x)),
      10,
    ),
  /到最终目的地/,
);
assert.deepEqual(sample, before);
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    permissions: [],
  });
  page.setDefaultTimeout(6000);
  const click = (q) => page.click(q);
  const saved = () =>
    page.evaluate(() =>
      JSON.parse(sessionStorage.getItem("guest-v4")).list.at(-1),
    );
  await page.goto("http://127.0.0.1:4173/");
  await page.waitForSelector("#start");
  await page.setInputFiles("[type=file]", {
    name: "sample.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(sample)),
  });
  await page.getByRole("heading", { name: sample.title }).first().waitFor();
  await click("#start");
  await click("#locate");
  await page.getByText(/定位不可用/).waitFor();
  await click('g[data-id="1"]');
  await click("#details [data-nav]");
  assert.equal(await page.inputValue("textarea[aria-label=目的地]"), target);
  const search = new URL(await page.getAttribute("#handoff a.active", "href"));
  assert.equal(search.searchParams.get("keyword"), target);
  assert.equal(
    new URL(await page.getAttribute("#addressSearch", "href")).searchParams.get(
      "keyword",
    ),
    "示例市 湖畔路 1 号",
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => (window.copied = text) },
    }),
  );
  await click("#copyPlace");
  assert.equal(await page.evaluate(() => window.copied), target);
  await page.evaluate(() => delete navigator.clipboard);
  assert(!decodeURIComponent(search.href).includes("等同伴"));
  await click("#backTrip");
  await click("#pocket");
  await click("#prepare");
  await page.waitForFunction(() =>
    document.querySelector("#prepared").textContent.includes("已开启"),
  );
  await click("#backTrip");
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const urls = await page.evaluate(async () =>
    (await (await caches.open((await caches.keys())[0])).keys()).map(
      (r) => new URL(r.url).pathname,
    ),
  );
  assert(urls.includes("/app.js"));
  assert(urls.every((x) => x === "/" || /^\/[a-z]+\.(js|css)$/.test(x)));
  await page.context().setOffline(true);
  await click('g[data-id="1"]');
  assert.equal(await page.innerText(".hero h2"), "早市");
  await click("#details [data-resume]");
  assert.equal(await page.innerText(".hero h2"), "湖边茶座");
  assert.match(await page.innerText(".liveNext"), /城市展览馆/);
  assert.match(
    await page.innerText(".deadline"),
    /14:00[\s\S]*到站 15:00 [\s\S]*到最终目的地 16:00/,
  );

  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    await click("#pocket");
    assert.match(
      await page.getAttribute("#snapshot canvas", "aria-label"),
      /湖边茶座.*西门.*等同伴.*城市展览馆.*14:00.*15:00.*16:00/,
    );
    assert(
      await page.evaluate(
        () =>
          document.querySelector("dialog").scrollWidth <=
          document.querySelector("dialog").clientWidth + 1,
      ),
    );
    await page.screenshot({ path: "private/card" + width + ".png" });
    if (width === 375) {
      const download = page.waitForEvent("download");
      await click("#saveCard");
      assert.match((await download).suggestedFilename(), /png$/);
      assert.equal(await (await download).failure(), null);
    }
    await click("#backTrip");
    await click(".hero [data-nav]");
    assert(await page.isHidden("#handoff"));
    assert.equal(await page.inputValue("textarea[aria-label=目的地]"), target);
    await page.screenshot({ path: "private/arrival" + width + ".png" });
    await click("#copyPlace");
    await page.getByText(/已复制|已选中/).waitFor();
    await click("#backTrip");
  }
  await page.setViewportSize({ width: 375, height: 812 });
  assert.equal((await saved()).items[0].state, "");
  await click("[data-map=fun]");
  assert.equal(await page.innerText(".hero h2"), "湖边茶座");
  await page.screenshot({ path: "private/continue375.png" });
  await click(".dock [data-view=plan]");
  assert(!(await page.isVisible("#row0")));
  assert.match(await page.innerText("#earlier summary"), /1 待确认/);
  const snap = await saved();
  await click("#delay");
  await page.fill("[name=minutes]", "28");
  assert(await page.isDisabled("form .active"));
  await click("#cancel");
  assert.deepEqual(await saved(), snap);
  await click("#delay");
  await page.fill("[name=minutes]", "20");
  assert.match(await page.innerText("#delayPreview"), /休息 30 → 10/);
  await click("form .active");
  assert.deepEqual((await saved()).items, preview);
  await click(".dock [data-view=trip]");
  await page.reload();
  await page.waitForSelector(".hero h2");
  assert.equal(await page.innerText(".hero h2"), "湖边茶座");
  assert.match(await page.innerText(".deadline"), /14:20/);
  assert.match(await page.innerText(".hero"), /西门/);
  await click("[data-act=跳过]");
  assert.match(await page.innerText("form"), /城市展览馆/);
  await click("#backTrip");
  assert.equal(await page.innerText(".hero h2"), "湖边茶座");
  await click("[data-act=跳过]");
  await click("#confirmSkip");
  assert.equal(upcoming((await saved()).items)[0].place, "城市展览馆");
  assert.equal((await saved()).items[0].state, "");
  await page.reload();
  await page.waitForSelector(".hero h2");
  assert.equal(await page.innerText(".hero h2"), "城市展览馆");
  for (const width of [320, 1280, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await page.reload();
    await page.waitForSelector(".hero h2");
    assert.equal(await page.innerText(".hero h2"), "城市展览馆");
    assert.match(await page.innerText(".deadline"), /到最终目的地 16:00/);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({ path: "private/recovered" + width + ".png" });
  }
  await page.context().setOffline(false);
  await click("#reconnect");
  await page.waitForSelector("#reconnect", { state: "hidden" });
  await page.reload();
  await page.waitForSelector(".hero h2");
  assert.equal(await page.innerText(".hero h2"), "城市展览馆");
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  console.log(
    "Resume, selection, deadlines, rest shortening, offline interaction and reload passed",
  );
} finally {
  await browser.close();
}
