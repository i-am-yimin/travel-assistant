import { repo, validate, delay } from "./model.js";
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
let db = repo.read() || { index: 0, list: [await repo.seed()] },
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
  $("main").innerHTML = `
<div class="heading"><div><small>TRAVEL JOURNAL　 /　 ${days.length} 天</small><h1>${esc(p.title)}</h1></div><button id="edit">编辑计划</button></div>
<nav>${days.map((d, i) => `<button data-day="${d}" class="${day === d ? "active" : ""}">${d}　周${"日一二三四五六"[new Date(d).getUTCDay()]}</button>`).join("")}</nav>
<div class="grid"><aside>
<section class="hero"><small>第 ${Math.max(1, days.indexOf(day) + 1)} 天　 /　 ${n} 站已处理 · 共 ${rows.length} 站</small>
<progress max="${rows.length || 1}" value="${n}"></progress>
${
  x
    ? `<div>当前任务　${x.time}　<span id="clock"></span></div><h2>${esc(x.place)}</h2><p>${esc(x.note)}</p>
<div class="tools">${nav(x)}开始导航 ↗</a><button data-act="完成">完成</button><button data-act="跳过">跳过</button></div>
<hr>下一站　${next ? next.time + " · " + esc(next.place) : "已是最后一站"}`
    : rows.length
      ? "今日行程已处理完毕"
      : "添加第一站，开始规划"
}</section>
<section class="info"><small>旅行预算</small><h3>${esc(p.budget || "待填写")}</h3><p>${esc(p.memo)}</p><small>${esc(p.change || "初始计划 · 本机数据")}</small></section></aside>
<article><div class="heading"><h3>当日路线</h3><div><button id="delay" ${x ? "" : "disabled"}>延误重排</button> <button class="active" id="add">＋ 加站</button></div></div>
<nav class="route">${rows.map((r, i) => `<button data-go="${i}">${i + 1}　${esc(r.place)}</button>`).join(" → ")}</nav>
${rows.map((r, i) => `<div id="row${i}" class="row ${r === x ? "current" : ""} ${r.state ? "muted" : ""}"><time>${r.time}</time><div><b>${esc(r.place)}</b> <small>${r.fixed ? "固定 " : ""}${r.state || (r === x ? "当前" : "")}</small><p>${esc(r.note)}</p><div class="tools">${nav(r)}高德 ↗</a><button data-edit="${i}">编辑</button>${r.state ? `<button data-reset="${i}">撤销</button>` : `<button data-skip="${i}">跳过</button>`}</div></div></div>`).join("")}</article></div>`;
  tick();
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
        { ...p, items: [...items, { ...r, ...data, fixed: !!data.fixed }] },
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
  if (d.go) $("#row" + d.go).scrollIntoView({ block: "center" });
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
$("#exporter").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }),
  );
  a.download = "journey.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$("#locate").onclick = () => {
  const geo = $("#geo"),
    fail = () =>
      (geo.textContent = "定位不可用或未获授权，仍可按地点打开高德。");
  geo.textContent = "正在请求单次定位…";
  if (!navigator.geolocation) return fail();
  navigator.geolocation.getCurrentPosition(
    ({ coords: c }) =>
      (geo.textContent =
        "本次位置（仅本页） " +
        c.latitude.toFixed(5) +
        ", " +
        c.longitude.toFixed(5) +
        " · 精度约 " +
        Math.round(c.accuracy) +
        " 米"),
    fail,
    { timeout: 10000 },
  );
};
render();
setInterval(tick, 10000);
