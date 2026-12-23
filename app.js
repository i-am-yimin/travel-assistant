import { forecast, amap, risk } from "./providers.js";
let started = false,
  send,
  chosen,
  recenter;
import { repo, validate, delay, example } from "./model.js";
const $ = (s) => document.querySelector(s),
  esc = (s) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;");
const today = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10);
const nav = (x) =>
  '<a target="_blank" rel="noreferrer" href="https://uri.amap.com/search?keyword=' +
  encodeURIComponent(x.place) +
  '&callnative=1">';
async function load() {
  try {
    return repo.read() || { index: 0, list: [await repo.seed()] };
  } catch {
    alert("本机计划无法读取，请核对存储和本地文件。将显示示例。");
    return { index: 0, list: [example] };
  }
}
let db = await load(),
  day,
  p,
  rows,
  days;
function update(data, selected) {
  try {
    repo.write(data);
  } catch {
    alert("保存失败，请检查浏览器存储空间");
    return;
  }
  db = data;
  day = selected;
  render();
}
function save(plan, message, add = false, selected = day) {
  const data = structuredClone(db);
  if (add) data.index = data.list.length;
  data.list[data.index] = {
    ...validate(plan),
    change: message + " · " + new Date().toLocaleString("zh-CN"),
  };
  update(data, selected);
}
function tick() {
  const x = rows.find((x) => !x.state);
  if (!x) return;
  const mins = Math.ceil(
    (Date.parse(day + "T" + x.time + ":00+08:00") - Date.now()) / 60000,
  );
  $("#clock").textContent =
    mins < 0
      ? "已过计划时间 " + -mins + " 分钟"
      : mins === 0
        ? "现在出发"
        : "还有 " +
          (mins >= 1440 ? Math.floor(mins / 1440) + " 天 " : "") +
          Math.floor((mins % 1440) / 60) +
          " 小时 " +
          (mins % 60) +
          " 分钟";
}
function render() {
  p = db.list[db.index];
  days = [...new Set(p.items.map((x) => x.date))];
  if (!days.includes(day))
    day = days.find((d) => d >= today()) || days.at(-1) || today();
  rows = p.items.filter((x) => x.date === day);
  const pending = rows.filter((x) => !x.state),
    [x, next] = pending,
    n = rows.length - pending.length;
  $("#plans").innerHTML = db.list
    .map((q, i) => `<option value="${i}">${esc(q.title)}</option>`)
    .join("");
  $("#plans").value = db.index;
  const current = rows.indexOf(x);
  const home =
    rows.find((r) => r.returnTrip) || rows.filter((r) => r.fixed).at(-1);
  const w = p.weather?.find((w) => w.date === day);
  const warnings = rows
    .map((r, i) => risk(r, rows[i + 1]))
    .filter((s, i) => !rows[i].state && s && !s.startsWith("余量"));
  const previous = $("article")?.scrollTop || 0;
  $("main").innerHTML = `
<div class="heading"><div><small>我的旅行　/　${esc(p.city || "自由行")}</small><h1>${esc(p.title)}</h1></div>
<div class="tools"><button id="edit">编辑计划</button><button id="exporter">导出 JSON</button><button class="active" id="start">${started ? "返回规划" : "开始出行　↗"}</button></div></div>
<nav>${days.map((d, i) => `<button data-day="${d}" class="${day === d ? "selected" : ""}">Day ${i + 1}　${d} 周${"日一二三四五六"[new Date(d).getUTCDay()]}</button>`).join("")}</nav>
<div class="grid"><section class="canvas">
<div class="strip"><button id="weather">☁　${w ? esc(w.city) + " " + esc(w.temp) + "°C · 降水 " + esc(w.rain) + "%" : "天气 · 待查询"}　›</button><span>${home ? (home.returnTrip ? "返程 " : "末个固定点 ") + home.time : "未设返程"}</span></div>
<div id="atlas"></div>
<div class="mapbar"><small id="status">路线示意 · 非真实地理位置</small><button id="provider">高德地图</button><button id="locate" aria-label="单次定位">◎</button></div>
<small id="geo" role="status"></small>
<div class="zoom"><button id="plus" aria-label="放大">＋</button><button id="minus" aria-label="缩小">－</button><button id="fit">全程</button></div>
<div class="details" id="details"></div>
</section>
<section class="panel">
<div class="hero">${
    x
      ? `<small>当前任务　${x.time}　<span id="clock"></span></small><h2>${esc(x.place)}</h2><p>${esc(x.note)}</p>
<div class="tools">${nav(x)}开始导航 ↗</a><button data-act="完成">完成</button><button data-act="跳过">跳过</button></div>
<div class="next">下一站　${next ? next.time + " · " + esc(next.place) : "已是最后一站"}</div>`
      : rows.length
        ? "行程已处理完毕"
        : "旅行准备就绪，添加第一站吧。"
  }
<progress max="${rows.length || 1}" value="${n}"></progress></div>
<div class="heading"><b>行程 ${n}/${rows.length}</b><div><button id="delay" ${x ? "" : "disabled"}>延误重排</button> <button id="add">＋ 加站</button></div></div>${warnings.length ? '<button class="warning" id="risks">' + warnings.length + " 处时间紧张，查看详情　›</button>" : ""}
<article>${rows
    .map(
      (
        r,
        i,
      ) => `<div id="row${i}" class="row ${r.state ? "muted" : ""}"><time>${r.time}</time><div>
<button class="place" data-go="${i}">${esc(r.place)}</button>
<small>${r.fixed ? "固定 " : ""}${r.state || (r === x ? "当前" : "")}</small>
<p>${esc(r.note)}</p>
${leg(r, i)}
<div class="tools">${nav(r)}高德 ↗</a><button data-edit="${i}">编辑</button>${r.state ? `<button data-reset="${i}">撤销</button>` : `<button data-skip="${i}">跳过</button>`}</div></div></div>`,
    )
    .join("")}</article>
</section></div>
<section class="summary"><div><small>预算与提醒</small><h3>${esc(p.budget || "待填写")}</h3><p>${esc(p.memo)}</p><small>${esc(p.change || "初始计划 · 本机数据")}</small></div>
<div><small>天气 · ${day}</small><h3>${w ? esc(w.city) + "　" + esc(w.temp) + " °C" : "未接入实时数据"}</h3>
${w ? `降水概率 ${esc(w.rain)}% · 最大风速 ${esc(w.wind)} km/h<p>${+w.rain >= 40 ? "有降雨风险，带伞并优先室内项目。" : "出发前复查短时天气。"}${+w.wind >= 40 ? " 风较强，减少户外停留。" : ""}</p><small>${esc(w.source)} · 保存于 ${esc(w.updated)} · 缓存</small>` : "可手动填写或按城市查询预报。"}<br><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather by Open-Meteo · GeoNames</a></div></section>`;
  $("article").scrollTop = previous;
  $("#exporter").onclick = exportPlan;
  $("#locate").onclick = locate;
  $("#weather").onclick = weather;
  $("#provider").onclick = provider;
  $("#start").onclick = () => {
    started = !started;
    document.body.classList.toggle("started", started);
    $("#start").textContent = started ? "返回规划" : "开始出行　↗";
    pick(Math.max(0, current), true);
    $(".grid").scrollIntoView();
  };
  draw(Math.max(0, current));
  tick();
}
function leg(r, i) {
  const margin = risk(r, rows[i + 1]);
  return `<div class="leg">${esc(r.mode || "待安排")} · ${r.actual ? "实际 " + esc(r.actual) + " 分" : r.duration ? "预计 " + esc(r.duration) + " 分" : "计划"} ${r.wait ? "＋ 等候 " + esc(r.wait) + " 分" : ""} <span class="${margin.startsWith("余量") ? "" : "warn"}">${margin}</span> ${r.mode === "铁路" ? '<a href="https://www.12306.cn/" target="_blank" rel="noreferrer">12306 ↗</a>' : ""}</div>`;
}
function draw(index) {
  send = null;
  const cols = Math.min(rows.length || 1, innerWidth < 800 ? 3 : 5),
    lines = Math.ceil(rows.length / cols) || 1;
  const points = rows.map((r, i) => {
    const line = Math.floor(i / cols);
    return [
      (line % 2 ? cols - 1 - (i % cols) : i % cols) * 140 + 80,
      55 + line * 96,
    ];
  });
  const W = cols * 140 + 20,
    H = lines * 96 + 30;
  $("#atlas").innerHTML = rows.length
    ? `<svg viewBox="0 0 ${W} ${H}" aria-label="可缩放站序图"><polyline fill="none" stroke="#fff" stroke-width="12" points="${points.join(" ")}"/><polyline fill="none" stroke="#3474f5" stroke-width="5" stroke-linejoin="round" points="${points.join(" ")}"/>${points.map(([a, b], i) => `<g role="button" tabindex="0" data-id="${i}" transform="translate(${a} ${b})"><circle r="19"/><text y="6">${i + 1}</text><text y="40" class="label">${esc(rows[i].place.slice(0, 7))}</text></g>`).join("")}</svg>`
    : "<h3>添加站点后，这里会生成路线</h3>";
  let zoom = 1,
    left = 0,
    top = 0;
  const svg = $("#atlas svg");

  function dimensions() {
    const ratio = svg.clientWidth / Math.max(1, svg.clientHeight);
    return [Math.max(W, H * ratio) / zoom, Math.max(H, W / ratio) / zoom];
  }
  const clamp = (v, max) => (max < 0 ? max / 2 : Math.min(max, Math.max(0, v)));
  function apply() {
    if (!svg) return;
    const [w, h] = dimensions();
    left = clamp(left, W - w);
    top = clamp(top, H - h);
    svg.setAttribute("viewBox", [left, top, w, h].join(" "));
  }
  function scale(v) {
    if (!svg) return;
    zoom = Math.max(1, Math.min(Math.max(16, lines), v));
    const [a, b] = points[chosen] || [0, 0];
    const [w, h] = dimensions();
    left = a - w / 2;
    top = b - h / 2;
    apply();
  }
  $("#plus").onclick = () => scale(zoom * 1.5);
  $("#minus").onclick = () => scale(zoom / 1.5);
  $("#fit").onclick = () => (send ? send({ fit: true }) : scale(1));
  let drag;
  if (svg) {
    svg.onpointerdown = (e) => {
      drag = [e.clientX, e.clientY, left, top];
    };
    svg.onpointermove = (e) => {
      if (!drag || !e.buttons || zoom === 1) return;
      const factor = svg.getScreenCTM().a;
      left = drag[2] + (drag[0] - e.clientX) / factor;
      top = drag[3] + (drag[1] - e.clientY) / factor;
      apply();
    };
    svg.onpointerup = svg.onpointercancel = () => (drag = null);
    svg.querySelectorAll("g").forEach((g, i) => {
      g.onclick = () => pick(i, true);
      g.onkeydown = (e) => {
        if (e.key === "Enter") pick(i, true);
      };
    });
  }
  recenter = () => scale(zoom);
  pick(index, false);
  if (svg) {
    const target = () =>
      Math.max(1, (H * svg.clientWidth) / (W * svg.clientHeight));
    scale(Math.min(target(), Math.max(1, lines / 3)));
  }
}
function pick(i, scroll) {
  const x = rows[i];
  if (!x) return;
  chosen = i;
  document
    .querySelectorAll(".row")
    .forEach((el, j) => el.classList.toggle("chosen", i === j));
  document
    .querySelectorAll("#atlas g")
    .forEach((el, j) => el.classList.toggle("chosen", i === j));
  $("#details").innerHTML =
    `<div><small>站点 ${i + 1}　 /　 ${x.time}</small><b>${esc(x.place)}</b>${leg(x, i)}</div>${nav(x)}导航 ↗</a>`;
  if (scroll) {
    const el = $("#row" + i);
    $("article").scrollTop = el.offsetTop;
  }
  if (send) send({ focus: i });
  else recenter();
}

const dialog = $("dialog"),
  form = $("form");
function modal(title, fields, apply, remove) {
  form.innerHTML =
    "<h3>" +
    title +
    "</h3>" +
    fields +
    '<div class="tools"><button class="active">保存</button><button type="button" id="cancel">取消</button>' +
    (remove ? '<button type="button" id="remove">删除站点</button>' : "") +
    "</div>";
  $("#cancel").onclick = () => dialog.close();
  if (remove)
    $("#remove").onclick = () => {
      if (confirm("确定删除该站？")) {
        remove();
        dialog.close();
      }
    };
  form.onsubmit = (e) => {
    e.preventDefault();
    try {
      apply(Object.fromEntries(new FormData(form)));
      dialog.close();
    } catch (err) {
      alert(err.message);
    }
  };
  dialog.showModal();
}
const field = (name, label, value = "", type = "text", extra = "") =>
  `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const area = (name, label, value = "") =>
  `<label>${label}<textarea name="${name}">${esc(value)}</textarea></label>`;
function plan(add) {
  const q = add ? { items: [] } : p;
  modal(
    add ? "新旅行" : "编辑旅行",
    field("title", "计划名称", q.title, "text", "required") +
      field("city", "目的地城市", q.city) +
      field("budget", "预算", q.budget) +
      area("memo", "备忘与提醒", q.memo),
    (data) => save({ ...q, ...data }, "保存计划", add, add ? null : day),
  );
}
function station(old) {
  const r = old || { date: day, time: "10:00", state: "" },
    items = p.items.filter((i) => i !== old);
  modal(
    old ? "编辑站点" : "新增站点",
    field("date", "日期", r.date, "date", "required") +
      field("time", "时间", r.time, "time", "required") +
      field(
        "place",
        "地点（含城市，供高德搜索）",
        r.place,
        "text",
        "required",
      ) +
      '<label>交通或活动<select name="mode">' +
      [
        "待安排",
        "步行",
        "公交",
        "地铁",
        "打车",
        "铁路",
        "候车",
        "演出",
        "用餐",
        "拍照",
      ]
        .map(
          (m) =>
            "<option " +
            (m === r.mode ? "selected" : "") +
            ">" +
            m +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      field(
        "duration",
        "本段预计分钟",
        r.duration,
        "number",
        "min=0 max=1440",
      ) +
      field("wait", "额外等候分钟", r.wait, "number", "min=0 max=1440") +
      field("actual", "实际耗时分钟", r.actual, "number", "min=0 max=1440") +
      '<label><input type="checkbox" name="returnTrip" ' +
      (r.returnTrip ? "checked" : "") +
      "> 标为返程（自动固定）</label>" +
      area("note", "任务、餐饮、拍照或提醒", r.note) +
      '<label><input type="checkbox" name="fixed" ' +
      (r.fixed ? "checked" : "") +
      "> 固定时间，延误时不移动</label>",
    (data) => {
      if (r.fixed && (data.date !== r.date || data.time !== r.time))
        throw Error("请先单独解除固定并保存");
      if (items.some((i) => i.date === data.date && i.time === data.time))
        throw Error("这个时间已有安排");
      save(
        {
          ...p,
          items: [
            ...items,
            {
              ...r,
              ...data,
              fixed: !!data.fixed || !!data.returnTrip,
              returnTrip: !!data.returnTrip,
            },
          ],
        },
        "更新站点",
        false,
        data.date,
      );
    },
    old && !r.fixed ? () => save({ ...p, items }, "删除站点") : null,
  );
}
$("#plans").onchange = (e) => update({ ...db, index: +e.target.value });
$("#create").onclick = () => plan(true);
$("main").onclick = (e) => {
  const { id, dataset: d } = e.target;
  if (d.day) {
    day = d.day;
    render();
  }
  if (d.go) {
    pick(+d.go, false);
    if (innerWidth < 800) $(".canvas").scrollIntoView();
  }
  if (id === "risks") {
    form.innerHTML =
      "<h3>换乘与时间提醒</h3>" +
      rows
        .map((r, i) => {
          const msg = risk(r, rows[i + 1]);
          return !r.state && msg && !msg.startsWith("余量")
            ? "<p>" +
                r.time +
                " " +
                esc(r.place) +
                " → " +
                esc(rows[i + 1].place) +
                " · " +
                msg +
                "</p>"
            : "";
        })
        .join("") +
      '<p>按手填耗时计算，固定站前少于 15 分钟会提醒。请核对路况和候车时间。</p><button type="button" id="close">关闭</button>';
    $("#close").onclick = () => dialog.close();
    dialog.showModal();
  }
  if (id === "edit") plan(false);
  if (id === "add" || d.edit) station(rows[d.edit]);
  if (d.act || d.reset || d.skip) {
    const x = d.act ? rows.find((i) => !i.state) : rows[d.reset ?? d.skip],
      state = d.act || (d.skip ? "跳过" : "");
    save(
      { ...p, items: p.items.map((i) => (i === x ? { ...x, state } : i)) },
      (state || "撤销") + " · " + x.place,
    );
  }
  if (id === "delay")
    modal(
      "顺延至下一固定站为止",
      field(
        "minutes",
        "延误分钟数",
        "15",
        "number",
        'required min="1" max="720"',
      ),
      (data) =>
        save(
          {
            ...p,
            items: [
              ...p.items.filter((x) => x.date !== day),
              ...delay(rows, +data.minutes),
            ],
          },
          "顺延 " + data.minutes + " 分钟",
        ),
    );
};
$("#theme").onclick = () => document.body.classList.toggle("night");
$("#importer").onclick = () => $("input[type=file]").click();
$("input[type=file]").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    if (f.size > 20000000) throw Error();
    save(
      JSON.parse((await f.text()).replace(/^\uFEFF/, "")),
      "本地导入",
      true,
      null,
    );
  } catch {
    alert("导入失败，请选择本站导出的有效 JSON（20 MB 以内）");
  }
};
function exportPlan() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }),
  );
  a.download = "journey.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function weather() {
  const w = p.weather?.find((w) => w.date === day);
  modal(
    "天气预报 · " + day,
    (w
      ? "<p>" +
        esc(w.source) +
        " · " +
        esc(w.updated) +
        " 缓存<br>" +
        esc(w.temp) +
        " °C · 降水 " +
        esc(w.rain) +
        "% · 风速 " +
        esc(w.wind) +
        " km/h<br>" +
        (+w.rain >= 40 ? "优先室内活动，带伞出门。" : "请复查当天预报。") +
        "</p>"
      : "") +
      field(
        "city",
        "预报城市",
        w?.city.split(" · ")[0] || p.city || "",
        "text",
        "required",
      ) +
      '<p>查询将向 Open-Meteo 发送城市名，确认后再发送城市中心坐标与日期。仅限个人非商业开发。</p><button type="button" id="query">查询并保存预报</button><p role="status" id="result">未接入实时数据 · 也可以手动填写</p>' +
      field("temp", "手动温度 °C（可写区间）", w?.temp, "text", "required") +
      field("rain", "降水概率 %", w?.rain, "number", "required min=0 max=100") +
      field(
        "wind",
        "最大风速 km/h",
        w?.wind,
        "number",
        "required min=0 step=any",
      ),
    (data) =>
      storeWeather({
        ...data,
        date: day,
        source: "手动",
        updated: new Date().toLocaleString("zh-CN"),
      }),
  );
  const result = $("#result"),
    btn = $("#query");
  btn.onclick = async () => {
    const city = form.elements.city.value.trim();
    if (!["localhost", "127.0.0.1"].includes(location.hostname))
      return (result.textContent = "生产环境须接入授权天气服务");
    if (!city) return (result.textContent = "请填写城市");
    btn.disabled = true;
    result.textContent = "正在查询城市…";
    try {
      const w = await forecast(city, day);
      if (!result.isConnected || !dialog.open) return;
      storeWeather(w);
      dialog.close();
    } catch (err) {
      result.textContent =
        "查询失败，请核对网络、城市和预报日期范围。可手动录入。";
      btn.disabled = false;
    }
  };
}
function storeWeather(w) {
  save(
    { ...p, weather: [...(p.weather || []).filter((x) => x.date !== day), w] },
    "更新天气",
  );
}
function provider() {
  if (send) {
    render();
    return;
  }
  modal(
    "高德地图 · 本地调试",
    "<p>保存即同意加载高德 SDK，并将当天 " +
      rows.length +
      " 个地点名称发给高德检索。仅展示首个匹配与直线连线，请核对地点。密钥仅供本次视图使用，修改行程后恢复示意图。</p>" +
      field(
        "key",
        "Web 端 JS API Key",
        "",
        "password",
        "required autocomplete=off",
      ) +
      field(
        "secret",
        "安全密钥（已部署代理时留空）",
        "",
        "password",
        "autocomplete=off",
      ),
    (options) => {
      const atlas = $("#atlas"),
        status = $("#status");
      status.textContent = "正在加载高德地图…";
      $("#provider").textContent = "回示意图";
      $("#plus").hidden = $("#minus").hidden = true;
      atlas.innerHTML =
        '<iframe title="高德地图" sandbox="allow-scripts"></iframe>';
      send = amap(
        $("iframe"),
        { ...options, places: rows.map((r) => r.place) },
        (i) => pick(i, true),
        (msg) => (status.textContent = msg),
      );
      queueMicrotask(() => form.replaceChildren());
    },
  );
}
function locate() {
  const geo = $("#geo");
  geo.textContent = "正在请求单次定位…";
  const fail = () =>
    (geo.textContent = "定位不可用或未获授权，仍可按地点打开高德。");
  if (!navigator.geolocation) return fail();
  navigator.geolocation.getCurrentPosition(
    ({ coords: c }) => {
      geo.textContent =
        "仅本页 · " +
        c.latitude.toFixed(5) +
        ", " +
        c.longitude.toFixed(5) +
        " ±" +
        Math.round(c.accuracy) +
        "m";
      if (
        geo.isConnected &&
        send &&
        confirm("向高德发送此 GPS 坐标并转换为地图位置？")
      ) {
        send({ gps: [c.longitude, c.latitude] });
        geo.textContent = "已向高德发送坐标";
      }
    },
    fail,
    { timeout: 10000 },
  );
}
$("#library").onclick = () => {
  form.innerHTML =
    "<h3>我的旅行</h3>" +
    db.list
      .map(
        (q, i) =>
          `<button type="button" class="trip" data-trip="${i}">${esc(q.title)}<small>${esc(q.city || "自由行")} · ${q.items[0]?.date || "待安排"} · ${q.items.length} 站</small></button>`,
      )
      .join("") +
    '<p>仅本机保存。导出 JSON 可交给可信的人导入，文件包含完整行程。暂不支持公开链接或云同步。</p><button type="button" id="close">关闭</button>';
  form.querySelectorAll(".trip").forEach(
    (el, index) =>
      (el.onclick = () => {
        dialog.close();
        update({ ...db, index });
      }),
  );
  $("#close").onclick = () => dialog.close();
  dialog.showModal();
};
render();
setInterval(tick, 10000);

matchMedia("(max-width:799px)").onchange = () => {
  if (!send) draw(chosen || 0);
};
