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
  read: () => JSON.parse(sessionStorage.getItem("guest-v4")),
  write: (data) => sessionStorage.setItem("guest-v4", JSON.stringify(data)),
  async seed() {
    return example;
  },
};

export function destination(row) {
  return [
    ...new Set(
      [row.city, row.place, row.address, row.entrance]
        .filter(Boolean)
        .map((s) => s.trim()),
    ),
  ].join(" ");
}
const arrivalLimits = {
  city: 48,
  address: 160,
  entrance: 64,
  arrivalNote: 160,
};
function arrivalFields(leg) {
  const out = {};
  for (const [key, max] of Object.entries(arrivalLimits)) {
    const s = leg[key];
    if (s === undefined) continue;
    if (typeof s !== "string" || s.length > max || /[\x00-\x1f]/.test(s))
      throw Error("请检查站点地址或入口信息");
    if (s.trim()) out[key] = s.trim();
  }
  return out;
}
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

        for (const k of ["duration", "actual", "wait"])
          if (leg[k] && (!/^\d{1,4}$/.test(leg[k]) || Number(leg[k]) > 1440))
            throw Error("请核对分钟数");
        const deadline = ["到站", "发车", "到最终目的地"].includes(leg.deadline)
          ? leg.deadline
          : "";
        const clean = (key) => (str(leg[key]) ? leg[key] : "");
        return {
          date,
          time,
          place,
          ...arrivalFields(leg),
          note,
          fixed: fixed || !!deadline || leg.returnTrip === true,
          deadline,
          resume: leg.resume === true,
          must: leg.must === true,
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
export const fromIndex = (items) =>
  Math.max(
    0,
    items.findIndex((r) => r.resume),
  );
export const upcoming = (items) =>
  items.slice(fromIndex(items)).filter((r) => !r.state);
const minute = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const clock = (n) =>
  [Math.floor(n / 60), n % 60].map((v) => String(v).padStart(2, "0")).join(":");
const fixed = (x) => x.fixed || x.returnTrip || x.deadline;
const duration = (x) =>
  Number(x.actual || x.duration || 0) + Number(x.wait || 0);
const label = (x) => x.deadline || (x.returnTrip ? "返程" : "固定安排");
export function timing(items) {
  const pending = upcoming(items);
  const bound = pending.findIndex(fixed);
  const goals = pending
    .filter((x) => x.deadline || x.returnTrip)
    .map((x) => label(x) + " " + x.time);
  if (bound < 0) return { value: "未设固定时限", goals };
  const target = pending[bound],
    caption = label(target) + " " + target.time;
  const info = goals.includes(caption) ? goals : [caption, ...goals];

  for (let i = bound; i < pending.length - 1; i++) {
    const r = pending[i],
      n = pending[i + 1];
    if (fixed(n) && minute(r.time) + duration(r) > minute(n.time))
      return { value: "后续时限冲突", goals: info, conflict: true };
  }
  const before = pending.slice(0, bound);
  if (
    before.some((r) => !r.actual && !r.duration) ||
    items.indexOf(target) - items.indexOf(pending[0]) !== bound
  )
    return { value: "耗时不全，请核对", goals: info };
  const time =
    minute(target.time) - before.reduce((sum, r) => sum + duration(r), 0);
  return {
    value: time >= 0 ? clock(time) : "需提前一天",
    goals: info,
    conflict: time < minute(pending[0].time),
  };
}
export function delay(items, minutes) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 720)
    throw Error("请输入 1 至 720 分钟");
  const result = structuredClone(items);
  const start = result.indexOf(upcoming(result)[0]);
  if (start < 0) throw Error("当前点之后没有待处理站点");
  if (fixed(result[start]))
    throw Error("当前站时间固定，请核对班次，原计划不变。");
  let offset = minutes;
  for (let i = start; i < result.length; i++) {
    const r = result[i];
    if (fixed(r) || r.state) break;
    const time = minute(r.time) + offset;
    if (time >= 1440) throw Error("会跨天，请另行安排");
    r.time = clock(time);
    if (r.mode === "可缩短休息" && !r.actual && !r.must) {
      const cut = Math.min(offset, Math.max(0, Number(r.duration || 0) - 5));
      if (cut) {
        r.duration = String(Number(r.duration) - cut);
        offset -= cut;
      }
    }
  }
  for (let i = start; i < result.length - 1; i++) {
    const r = result[i],
      n = result[i + 1];
    if (r.state || n.state) {
      if (minute(r.time) >= minute(n.time)) throw Error("与已处理记录冲突");
      continue;
    }
    if (minute(r.time) + Math.max(1, duration(r)) > minute(n.time))
      throw Error(
        "时间冲突：" +
          r.place +
          " 后无法按时衔接 " +
          n.time +
          " " +
          n.place +
          "（" +
          (fixed(n) ? label(n) : n.must ? "必去" : "下一站") +
          "）。请手动调整。",
      );
  }
  return result;
}
export function differences(original, result) {
  return result.flatMap((r, i) => {
    const old = original[i];
    if (old.time === r.time && old.duration === r.duration) return [];
    return [
      r.place +
        "　" +
        old.time +
        " → " +
        r.time +
        (old.duration !== r.duration
          ? " · 休息 " + old.duration + " → " + r.duration + " 分钟"
          : ""),
    ];
  });
}
