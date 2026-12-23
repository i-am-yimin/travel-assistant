import { accounts } from "./ledger.js";
export const example = {
  title: "湖畔慢游",
  city: "杭州",
  budget: "约 ¥200",
  memo: "示例计划 · 记得带相机",
  items: [
    ["09:00", "杭州西湖", "散步"],
    ["12:00", "杭州河坊街", "午餐"],
    ["16:00", "杭州站", "返程"],
  ].map(([time, place, note], i) => ({
    date: "2027-05-01",
    time,
    place,
    note,
    fixed: i === 2,
    state: "",
  })),
};
export const repo = {
  read: () => JSON.parse(localStorage.getItem("journeys1")),
  write: (data) => localStorage.setItem("journeys1", JSON.stringify(data)),
  async seed() {
    const r = await fetch("/seed");
    return r.ok ? validate(await r.json()) : example;
  },
};
export function validate(p) {
  const str = (x) => typeof x === "string" && x.length <= 5000;
  if (
    !p ||
    ![p.title, p.budget, p.memo].every(str) ||
    !p.title.trim() ||
    !Array.isArray(p.items) ||
    p.items.length > 1000
  )
    throw Error("计划格式不正确");
  return {
    ...accounts(p),
    checks: Array.isArray(p.checks)
      ? [
          ...new Set(
            p.checks.filter((i) => Number.isInteger(i) && i >= 0 && i < 5),
          ),
        ]
      : [],
    title: p.title,
    city: str(p.city) ? p.city : "",
    weather: Array.isArray(p.weather)
      ? p.weather
          .filter(
            (w) =>
              w &&
              [
                w.date,
                w.city,
                w.source,
                w.updated,
                w.temp,
                w.wind,
                w.rain,
              ].every(str),
          )
          .map(({ date, city, source, updated, temp, wind, rain }) => ({
            date,
            city,
            source,
            updated,
            temp,
            wind,
            rain,
          }))
      : [],
    budget: p.budget,
    memo: p.memo,
    items: p.items
      .map(({ date, time, place, note, fixed, state, ...leg }) => {
        if (
          ![date, time, place, note].every(str) ||
          !place.trim() ||
          !/^\d{4}-\d\d-\d\d$/.test(date) ||
          new Date(date).toISOString().slice(0, 10) !== date ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
          typeof fixed !== "boolean" ||
          !["", "完成", "跳过"].includes(state)
        )
          throw Error("站点格式不正确");

        const clean = (key) => (str(leg[key]) ? leg[key] : "");
        return {
          date,
          time,
          place,
          note,
          fixed,
          state,
          mode: clean("mode"),
          duration: clean("duration"),
          wait: clean("wait"),
          actual: clean("actual"),
          returnTrip: leg.returnTrip === true,
        };
      })
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)),
  };
}
export function delay(items, minutes) {
  const result = structuredClone(items);
  let shifted = false;
  for (const x of result) {
    if (x.state) continue;
    if (x.fixed) {
      if (shifted) break;
      throw Error("当前为固定站，请先处理该站");
    }
    const [h, m] = x.time.split(":").map(Number);
    const t = h * 60 + m + minutes;
    if (t >= 1440) throw Error("会跨天，请手动调整");
    x.time = [Math.floor(t / 60), t % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
    shifted = true;
  }
  if (result.some((x, i) => i && x.time <= result[i - 1].time))
    throw Error(
      "会撞上固定时间或已处理站点，请缩短延误或跳过可选项目。原计划未变。",
    );
  return result;
}
