import { accountPanel, call, roles } from "./account.js";
import { landscape, tools } from "./journey.js";
let screen = "home";
import { wallet } from "./ledger.js";
import { tracker } from "./tracking.js";
import { diagram } from "./art.js";
let mode = "line";
const tracking = tracker(() => send);
import { forecast, amap, risk } from "./providers.js";
let started = false,
  send,
  chosen,
  recenter;
import {
  destination,
  repo,
  validate,
  delay,
  example,
  upcoming,
  fromIndex,
  timing,
  differences,
} from "./model.js";
const $ = (s) => document.querySelector(s),
  esc = (s) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;");
const today = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10);
const nav = (x) => '<button type="button" data-nav="' + rows.indexOf(x) + '">';
function arrival(x) {
  const details = [x.city, x.address, x.entrance]
    .filter(Boolean)
    .map(esc)
    .join(" · ");
  return (
    (details ? '<div class="arrival">' + details + "</div>" : "") +
    (x.arrivalNote
      ? '<small class="arrival">' + esc(x.arrivalNote) + "</small>"
      : "")
  );
}
const cardTarget = (x) =>
  destination(x) + (x.arrivalNote ? " ｜ " + x.arrivalNote : "");
const restricted = document.documentElement.dataset.restricted === "true";
const pins = new Map();
function network() {
  const off = !navigator.onLine;
  if ($("#net")) {
    const net = $("#net");
    net.textContent =
      off || recovering
        ? session
          ? "账户离线 · 仅已加载内容，请勿刷新"
          : sessionStorage.getItem(resumeKey)
            ? "访客副本 · 当前标签页可恢复"
            : "离线 · 请勿刷新，可保存图片"
        : "";
    if (recovering && !off)
      net.textContent = session
        ? "网络可用 · 账户版本待核对"
        : "正在使用访客副本 · 服务连接待核对";
    else if (off && !session && sessionStorage.getItem(resumeKey))
      net.textContent = "离线 · 当前标签页可恢复";
    if (recovering || off) {
      const btn = document.createElement("button");
      btn.id = "reconnect";
      btn.textContent = "检查连接";
      btn.onclick = retryConnection;
      net.append(btn);
    }
  }
  if ($("#provider")) $("#provider").disabled = off;
  if (off && send) {
    draw(chosen || 0);
  }
  if ($("#handoff")) {
    $("#handoff").hidden = off;
    $("#netHint").textContent = off
      ? "当前离线，可复制地点，联网后再打开地图。"
      : "点链接将向高德发送相应地点、地址或标记，不附带当前位置。请在高德核对起终点和交通方式。";
  }
}
for (const name of ["online", "offline"])
  addEventListener(name, () => {
    if (name === "offline") recovering = true;
    network();
  });
function navigateTo(i) {
  const row = rows[i],
    pin = pins.get(i);
  const url = new URL("https://uri.amap.com/" + (pin ? "marker" : "search"));
  url.search = new URLSearchParams({
    ...(pin
      ? { position: pin.join(","), name: destination(row), coordinate: "gaode" }
      : { keyword: destination(row), view: "map" }),
    src: "xingjian",
    callnative: "1",
  });
  const native = esc(url.href);
  url.searchParams.set("callnative", "0");
  form.innerHTML =
    "<h3>确认目的地</h3><small>" +
    row.time +
    " · " +
    (pin
      ? "你已核对该标记 · 请再次确认入口"
      : "关键词搜索 · 尚未核实入口或分店") +
    '</small><textarea readonly aria-label="目的地">' +
    esc(destination(row)) +
    "</textarea>" +
    (row.arrivalNote
      ? '<small class="arrival">不发送至地图 · ' +
        esc(row.arrivalNote) +
        "</small>"
      : "") +
    '<button type="button" id="copyPlace">复制完整地点</button><p role="status" id="netHint"></p><div id="handoff"><a class="active" target="_blank" rel="noreferrer" href="' +
    native +
    '">打开高德地图 ↗</a><a target="_blank" rel="noreferrer" href="' +
    esc(url.href) +
    '">使用网页版 ↗</a></div><button type="button" id="backTrip">返回行程</button>';

  if (row.address) {
    const address = [row.city, row.address].filter(Boolean).join(" ");
    const fallback = new URL("https://uri.amap.com/search");
    fallback.search = new URLSearchParams({
      keyword: address,
      view: "map",
      src: "xingjian",
      callnative: "0",
    });
    const a = document.createElement("a");
    a.href = fallback.href;
    a.target = "_blank";
    a.rel = "noreferrer";
    a.id = "addressSearch";
    a.textContent = "仅搜地址 ↗";
    $("#handoff").append(a);
  }
  $("#copyPlace").onclick = async (e) => {
    const button = e.currentTarget,
      area = form.querySelector("textarea");
    try {
      await navigator.clipboard.writeText(destination(row));
      button.textContent = "已复制";
    } catch {
      area.focus();
      area.select();
      button.textContent = "已选中，请手动复制";
    }
  };
  network();
  showSheet();
}
function showSheet() {
  form.onsubmit = (e) => e.preventDefault();
  $("#backTrip").onclick = () => dialog.close();
  dialog.showModal();
}
function pocket() {
  const [x, next] = upcoming(rows),
    safe = timing(rows);
  const lines = [
    "行笺   /   " + day,
    "当前站",
    x.time + "   " + cardTarget(x),
    "下一站",
    next ? next.time + "   " + cardTarget(next) : "已是最后一站",
    "最晚安全出发",
    safe.value + "  " + (safe.conflict ? "计划冲突" : ""),
    ...safe.goals,
    "按计划耗时估算 · 不含实时路况",
    "生成于 " + new Date().toLocaleString("zh-CN"),
  ];
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d");
  const layout = [];
  let y = 38;
  lines.forEach((line, i) => {
    const size = [2, 4, 6].includes(i) ? 32 : 21;
    const font = (size === 32 ? "600 " : "") + size + "px system-ui";
    ctx.font = font;
    let part = "";
    const flush = () => {
      layout.push({
        text: part,
        font,
        y: (y += size + 13),
        color: size === 32 ? "#142335" : i < 6 ? "#095dc2" : "#485365",
      });
      part = "";
    };
    for (const ch of line) {
      if (ctx.measureText(part + ch).width > 486) flush();
      part += ch;
    }
    flush();
    y += 12;
  });
  canvas.width = 1140;
  canvas.height = (y + 42) * 2;
  ctx.scale(2, 2);
  ctx.fillStyle = "#f3f7fd";
  ctx.fillRect(0, 0, 570, y + 42);
  for (const item of layout) {
    ctx.font = item.font;
    ctx.fillStyle = item.color;
    ctx.fillText(item.text, 42, item.y);
  }
  form.innerHTML =
    '<h3>离线出行卡</h3><div id="snapshot"></div><p>静态图片含地点与时间，退出后文件仍会保留。请仅在个人设备保存，计划变化后重新生成。</p><div class="tools"><button type="button" class="active" id="saveCard">保存图片</button><button type="button" id="backTrip">返回行程</button></div>';
  canvas.setAttribute("aria-label", lines.join(" · "));
  $("#snapshot").append(canvas);
  if (!restricted) setupRecovery();
  $("#saveCard").onclick = () =>
    canvas.toBlob((blob) => {
      if (!blob) return alert("保存失败，请截图留存");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "trip-" + day + ".png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
  showSheet();
}

const resumeKey = "journey-resume";
let recovering = false;
function remember() {
  if (session) {
    const t = selectedTrip();
    history.replaceState(
      t && screen === "trip" && upcoming(rows).length
        ? { trip: t.id, dayIndex: days.indexOf(day) }
        : null,
      "",
    );
    return;
  }
  if (!session && sessionStorage.getItem(resumeKey))
    sessionStorage.setItem(
      resumeKey,
      JSON.stringify({ day, mode: mode === "fun" ? "fun" : "line" }),
    );
}
function setupRecovery() {
  const controls = document.createElement("div");
  controls.className = "recovery";
  controls.innerHTML =
    '<button type="button" id="prepare"></button><small id="prepared" role="status"></small>';
  form.append(controls);
  const btn = $("#prepare"),
    hint = $("#prepared");
  function paint() {
    if (session) {
      btn.textContent = "准备断网重连页";
      hint.textContent =
        "仅保存公开网页。断网刷新后需联网核验权限才能恢复，请同时保存图片。";
      return;
    }
    const enabled = !!sessionStorage.getItem(resumeKey);
    btn.textContent = enabled ? "关闭访客离线恢复" : "开启访客离线恢复";
    hint.textContent = enabled
      ? "已开启 · 在此标签页刷新可继续，关闭标签页可能丢失计划。"
      : "只缓存公开网页文件。访客计划留在当前标签页，登录将关闭恢复。";
  }
  paint();
  btn.onclick = async () => {
    if (sessionStorage.getItem(resumeKey)) {
      sessionStorage.removeItem(resumeKey);
      paint();
      network();
      return;
    }
    if (!navigator.onLine || !navigator.serviceWorker) {
      hint.textContent = "请联网并使用 HTTPS 或本机浏览器，也可保存图片。";
      return;
    }
    btn.disabled = true;
    hint.textContent = "正在准备离线页面…";
    try {
      const reg = await navigator.serviceWorker.register("/shell.js");
      await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => setTimeout(reject, 12000)),
      ]);
      if (!reg.active) throw Error();
      if (session) {
        hint.textContent = "重连页已准备好 · 账户行程仍需联网读取";
        return;
      }
      if (!repo.read()) repo.write(db);
      sessionStorage.setItem(resumeKey, "{}");
      remember();
      paint();
      network();
    } catch {
      hint.textContent = "准备失败，请检查网络与浏览器存储，或保存图片。";
    } finally {
      btn.disabled = false;
    }
  };
}
function retryConnection() {
  const btn = $("#reconnect");
  btn.disabled = true;
  call("state")
    .then((state) => {
      if (session && session.account.id === state.account.id) {
        const original = selectedTrip(),
          latest = state.trips.find((t) => t.id === original?.id);
        if (
          !latest ||
          latest.role !== original.role ||
          latest.version !== original.version
        ) {
          location.reload();
          return;
        }
        recovering = false;
        network();
        return;
      }
      sessionStorage.removeItem(resumeKey);
      location.reload();
    })
    .catch((err) => {
      if (err.code === 401 && !session) {
        recovering = false;
        network();
        return;
      }
      if (err.code === 401) return clearSession();
      btn.disabled = false;
      btn.textContent = "连接失败 · 再试";
    });
}

let session;
while (true) {
  try {
    session = await call("state");
    break;
  } catch (err) {
    if (
      !restricted &&
      !err.code &&
      sessionStorage.getItem(resumeKey) &&
      sessionStorage.getItem("guest-v4")
    )
      recovering = true;
    else if (err.code !== 401) {
      $("main").innerHTML =
        '<h2>当前无法核验账户</h2><p>请联网重试，或查看之前保存的出行卡。此页没有缓存账户行程。</p><button id="retry">重试</button>';
      await new Promise((resolve) => {
        $("#retry").onclick = () => {
          $("#retry").disabled = true;
          $("#retry").textContent = "正在连接…";
          resolve();
        };
      });
      continue;
    }
    break;
  }
}
if (restricted && !session) {
  location.replace("/");
  await new Promise(() => {});
}
const channel = window.BroadcastChannel
  ? new BroadcastChannel("journey-auth")
  : {};
function clearSession() {
  history.replaceState(null, "");
  sessionStorage.removeItem(resumeKey);
  tracking.stop();
  send?.dispose();
  window.onmessage = null;
  document.body.replaceChildren();
  location.reload();
}
channel.onmessage = clearSession;
addEventListener("pageshow", (e) => {
  if (e.persisted) clearSession();
});
function selectedTrip() {
  return session?.trips[db.index];
}
async function load() {
  if (session) return { index: 0, list: session.trips.map((t) => t.plan) };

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

if (session) {
  sessionStorage.removeItem(resumeKey);
  const saved = history.state,
    index = session.trips.findIndex((t) => t.id === saved?.trip);
  if (index >= 0) {
    db.index = index;
    day = [...new Set(db.list[index].items.map((r) => r.date))][saved.dayIndex];
    screen = "trip";
  }
  history.replaceState(null, "");
} else if (sessionStorage.getItem(resumeKey)) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(resumeKey));
    day = saved.day;
    mode = saved.mode === "fun" ? "fun" : "line";
    screen = "trip";
  } catch {
    sessionStorage.removeItem(resumeKey);
  }
}
function update(data, selected) {
  try {
    if (!session) repo.write(data);
  } catch {
    alert("保存失败，请检查浏览器存储空间");
    return;
  }
  if (db.index !== data.index) {
    tracking.stop("");
    screen = data.list[data.index].items.length ? "home" : "plan";
    started = false;
  }
  db = data;
  day = selected;
  render();
}

async function persist(data, selected, add) {
  const target = selectedTrip();
  const plan = data.list[data.index];
  document.body.inert = true;
  try {
    const stored = await call(add ? "create" : "save", {
      plan,
      account: session.account.id,
      trip: target?.id,
      version: target?.version,
    });
    session.trips[data.index] = {
      ...stored,
      plan,
      role: add ? "owner" : target.role,
    };
    if (add) {
      screen = plan.items.length ? "home" : "plan";
      started = false;
    }
    update(data, selected);
    $("#sync").textContent = roles[selectedTrip().role] + " · 已保存到本机账户";
  } catch (err) {
    if (err.code === 401 || err.code === 403 || err.code === 404) {
      alert(err.message);
      location.reload();
      return;
    }
    dialog.close();
    form.onsubmit = (e) => e.preventDefault();
    form.innerHTML =
      "<h3>未能确认保存</h3><p>" +
      esc(err.message) +
      ' 先导出这次修改，再刷新核对服务器版本。草稿含账本，请妥善保管。</p><button id="draft" class="active">导出草稿</button><button id="reload">刷新</button><button id="discard">放弃修改</button>';
    if (!err.code && !add) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.id = "retrySave";
      retry.textContent = "按原版本重试保存";
      retry.onclick = () => {
        dialog.close();
        persist(data, selected, false);
      };
      $("#draft").after(retry);
    }
    $("#draft").onclick = () => exportPlan(plan);
    $("#reload").onclick = () => location.reload();
    $("#discard").onclick = () => dialog.close();
    dialog.showModal();
    if ($("#sync")) $("#sync").textContent = "未保存";
  } finally {
    document.body.inert = false;
  }
}
function save(plan, message, add = false, selected = day) {
  if (session && !add && selectedTrip()?.role === "viewer") {
    alert("你拥有只读权限。");
    return;
  }

  const data = structuredClone(db);
  if (add) data.index = data.list.length;
  data.list[data.index] = {
    ...validate(plan),
    change: message + " · " + new Date().toLocaleString("zh-CN"),
  };
  if (session) return persist(data, selected, add);
  update(data, selected);
}
function tick() {
  const x = upcoming(rows)[0];
  if ($("#now"))
    $("#now").textContent = new Date(Date.now() + 28800000)
      .toISOString()
      .slice(11, 16);
  if (!x) return;
  const mins = Math.ceil(
    (Date.parse(day + "T" + x.time + ":00+08:00") - Date.now()) / 60000,
  );
  if (!$("#clock")) return;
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
  const currentTrip = selectedTrip();
  accountPanel({
    session,
    selected: currentTrip,
    dialog,
    form,
    esc,
    importTrip: async (plan) => {
      dialog.close();
      await save(plan, "选择导入", true, null);
    },
  });
  document.body.classList.toggle("viewer", currentTrip?.role === "viewer");
  p = db.list[db.index];
  if (!p) {
    rows = [];
    document.body.dataset.view = "home";
    $("main").innerHTML =
      '<section class="welcome"><h1>第一趟旅行，去哪儿？</h1><p>先给旅行取个名字，再添加出发地和第一站。也可以从账户选择旧计划，或导入 JSON 副本。</p><button id="begin" class="active">创建第一趟旅行</button><button id="choose">选择本机计划</button><p id="sync" role="status"></p></section>';
    $("#begin").onclick = () => plan(true);
    $("#choose").onclick = () => {
      $("#identity").click();
      $("#localImport").click();
    };
    return;
  }

  days = [...new Set(p.items.map((x) => x.date))];
  if (!days.includes(day))
    day = days.find((d) => d >= today()) || days.at(-1) || today();
  rows = p.items.filter((x) => x.date === day);
  const safe = timing(rows),
    prior = fromIndex(rows),
    unconfirmed = rows.slice(0, prior).filter((r) => !r.state).length;
  const pending = upcoming(rows),
    [x, next] = pending,
    n = rows.filter((r) => r.state).length;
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
    .filter(
      (s, i) => i >= prior && !rows[i].state && s && !s.startsWith("余量"),
    );
  const previous = $("article")?.scrollTop || 0;
  $("main").innerHTML = `
<div class="access"><small id="sync" role="status">${session ? roles[currentTrip.role] + " · 本机账户" : "访客体验 · 关闭标签页前请导出"}</small>${currentTrip?.role === "owner" ? '<button id="manageTrip">成员权限</button>' : ""}</div><section id="home">
<div class="cover">${landscape()}<div class="intro"><small>${days[0] || "待定日期"}　·　${days.length} 天　·　${p.items.length} 站</small><h1>${esc(p.title)}</h1>
<p>${x ? "从 " + esc(x.place) + " 开始，" + (home ? home.time + " " + (home.returnTrip ? "返程" : "固定安排") : "按你的节奏出发。") : rows.length ? "当前路线已结束，请核对前序站点" : "先添加想去的地方，再安排时间。"}</p>
<div class="tools"><button id="start" class="active">${rows.length ? (x ? "开始出行" : "回顾行程") : "添加第一站"}</button><button data-view="plan">查看计划</button></div></div></div>
<h2>旅行准备</h2><div class="menu"><button id="check">行前清单 <small>${p.checks?.length || 0}/5　›</small></button><button id="offline">保存离线行程 <small>TXT　↓</small></button><button id="review">旅行回顾　›</button></div>
</section>
<div class="planTitle"><h1>${esc(p.title)}</h1><div><button id="edit">编辑计划</button><button id="exporter">导出 JSON</button></div></div>
<nav>${days.map((d, i) => `<button data-day="${d}" class="${day === d ? "selected" : ""}">Day ${i + 1}　${d} 周${"日一二三四五六"[new Date(d).getUTCDay()]}</button>`).join("")}<button id="sky">天气</button></nav>
<div class="dock"><button data-view="home">概览</button><button data-view="plan">行程</button><button data-view="trip">出行</button><div id="wallet"></div></div><div class="grid"><section class="canvas">
<div class="strip"><button id="weather">☁　${w ? esc(w.city) + " " + esc(w.temp) + "°C · 降水 " + esc(w.rain) + "%" : "天气 · 待查询"}　›</button><span>${home ? (home.returnTrip ? "返程 " : "末个固定点 ") + home.time : "未设返程"}</span></div>
<div class="switcher"><button data-map="road">道路图</button><button data-map="line">路线简图</button><button data-map="fun">Q 版地图</button></div><div id="atlas"></div>
<small id="net" role="status"></small><div class="mapbar"><small id="status"></small><button id="provider">配置高德</button></div>
<div class="tracking"><button id="locate"></button><button id="pause">暂停</button><button id="follow">跟随位置</button><button id="current">回到当前</button></div><small id="proximity"></small>
<small id="geo" role="status"></small>
<div class="zoom"><button id="plus" aria-label="放大">＋</button><button id="minus" aria-label="缩小">－</button><button id="fit">全程</button></div>
<div class="details" id="details"></div>
</section>
<section class="panel">
<div class="hero">${
    x
      ? `<small>现在 <span id="now"></span> · 计划 ${x.time}　<span id="clock"></span></small><h2>${esc(x.place)}</h2>${arrival(x)}<div class="liveNext">下一站　${next ? next.time + " · " + esc([next.place, next.entrance].filter(Boolean).join(" · ")) : "已是最后一站"}</div>
<div class="deadline"><b>最晚安全出发　${safe.value}</b><small>${safe.conflict ? "计划冲突 · " : ""}${safe.goals.join(" / ")} · 按填写耗时估算</small></div>
<div class="tools">${nav(x)}开始导航</button><button data-act="完成">完成</button><button data-act="跳过">跳过</button></div><button id="pocket">离线出行卡 ↓</button><p>${esc(x.note)}</p>
`
      : rows.length
        ? unconfirmed
          ? "本段结束，仍有 " + unconfirmed + " 个此前站点待确认"
          : "行程已处理完毕"
        : "旅行准备就绪，添加第一站吧。"
  }
<small class="count">${unconfirmed ? "此前 " + unconfirmed + " 站待确认 · " : ""}已处理 ${n}/${rows.length}　${home ? (home.returnTrip ? "返程 " : "固定 ") + home.time : ""}</small><progress max="${rows.length || 1}" value="${n}"></progress></div>
<div class="heading"><b>行程 ${n}/${rows.length}</b><div><button id="delay" ${x ? "" : "disabled"}>延误重排</button> <button id="add">＋ 加站</button></div></div>${warnings.length ? '<button class="warning" id="risks">' + warnings.length + " 处时间紧张，查看详情　›</button>" : ""}
<div class="actions"><button id="adjust">临时调整</button><button id="undo">撤销调整</button></div><article>${rows
    .map(
      (
        r,
        i,
      ) => `<div id="row${i}" class="row ${r.state ? "muted" : ""}"><time>${r.time}</time><div>
<button class="place" data-go="${i}">${esc(r.place)}</button>${arrival(r)}
<small>${r.fixed ? (r.deadline || "固定") + " " : r.must ? "必去 " : ""}${r.state || (r === x ? "当前" : "")}</small>
<p>${esc(r.note)}</p>
${leg(r, i)}
<div class="tools">${nav(r)}高德</button><button data-edit="${i}">编辑</button>${r !== x ? `<button data-resume="${i}">从这里继续</button>` : ""}${r.state ? `<button data-reset="${i}">撤销</button>` : `<button data-skip="${i}">跳过</button>`}</div></div></div>`,
    )
    .join("")}</article>
</section></div>
<section class="summary"><div><small>预算与提醒</small><h3>${esc(p.budget || "待填写")}</h3><p>${esc(p.memo)}</p><small>${esc(p.change || "初始计划 · 本机数据")}</small></div>
<div><small>天气 · ${day}</small><h3>${w ? esc(w.city) + "　" + esc(w.temp) + " °C" : "未接入实时数据"}</h3>
${w ? `降水概率 ${esc(w.rain)}% · 最大风速 ${esc(w.wind)} km/h<p>${+w.rain >= 40 ? "有降雨风险，带伞并优先室内项目。" : "出发前复查短时天气。"}${+w.wind >= 40 ? " 风较强，减少户外停留。" : ""}</p><small>${esc(w.source)} · 保存于 ${esc(w.updated)} · 缓存</small>` : "可手动填写或按城市查询预报。"}<br><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather by Open-Meteo · GeoNames</a></div></section>`;

  if (prior > 0) {
    const fold = document.createElement("details");
    fold.id = "earlier";
    fold.innerHTML =
      "<summary>之前 " + prior + " 站 · " + unconfirmed + " 待确认</summary>";
    for (let i = 0; i < prior; i++) fold.append($("#row" + i));
    $("article").prepend(fold);
  }
  if (currentTrip?.role === "viewer")
    document.querySelectorAll("[data-resume]").forEach((el) => el.remove());
  $("article").scrollTop = previous;
  if ($("#manageTrip"))
    $("#manageTrip").onclick = () => {
      $("#identity").click();
      $("#manage").click();
    };
  if (currentTrip?.role === "viewer") {
    $("#weather").disabled = true;
    $("#sky")?.setAttribute("disabled", "");
    if (!rows.length) $("#start").hidden = true;
  }
  if (!rows.length && currentTrip?.role !== "viewer") {
    $("article").innerHTML =
      "<p>还没有站点。点「加站」，填写日期、时间和含城市的地点。返程车次可设为固定。</p>";
  }
  $("#exporter").onclick = () => exportPlan();
  wallet({ p, day, rows, save, esc, field, modal, dialog, form });
  tools({ p, day, rows, modal, form, dialog, save, esc });
  $(".summary").prepend($(".strip"));
  tracking.bind();
  $("#current").onclick = () => pick(Math.max(0, current), true);
  document.querySelectorAll("[data-map]").forEach(
    (btn) =>
      (btn.onclick = () => {
        if (mode === btn.dataset.map) return;
        mode = btn.dataset.map;
        remember();
        draw(chosen || 0);
      }),
  );
  $("#weather").onclick = weather;
  if (!$("#sky"))
    $("nav").insertAdjacentHTML("beforeend", '<button id="sky">天气</button>');
  $("#sky").onclick = weather;
  $("#sky").disabled = currentTrip?.role === "viewer";
  $("#sky").textContent = w ? w.temp + "°C · " + w.rain + "% 降水" : "天气";
  $("#provider").onclick = provider;
  network();

  function view(target, scroll = true) {
    if (screen === "trip" && target !== "trip") tracking.stop();
    screen = target;
    remember();
    started = screen === "trip";
    document.body.classList.toggle("started", started);
    document.body.dataset.view = target;
    document.querySelectorAll("[data-view]").forEach((btn) => {
      if (btn !== document.body)
        btn.setAttribute(
          "aria-current",
          btn.dataset.view === screen ? "page" : "false",
        );
    });
    if (scroll) window.scrollTo(0, 0);
    if (started && !send) draw(Math.max(0, current));
    if (!started && send) draw(chosen || 0);
  }
  $("#start").onclick = () => {
    if (rows.length && !x) {
      $("#review").click();
      return;
    }
    if (!rows.length) {
      view("plan");
      station();
    } else view("trip");
  };
  document
    .querySelectorAll("button[data-view]")
    .forEach((btn) => (btn.onclick = () => view(btn.dataset.view)));
  view(screen, false);
  if (!started) draw(Math.max(0, current));
  tick();
}
function leg(r, i) {
  const margin = risk(r, rows[i + 1]);
  return `<div class="leg">${esc(r.mode || "待安排")} · ${r.actual ? "实际 " + esc(r.actual) + " 分" : r.duration ? "预计 " + esc(r.duration) + " 分" : "计划"} ${r.wait ? "＋ 等候 " + esc(r.wait) + " 分" : ""} <span class="${margin.startsWith("余量") ? "" : "warn"}">${margin}</span> ${r.mode === "铁路" ? '<a href="https://www.12306.cn/" target="_blank" rel="noreferrer">12306 ↗</a>' : ""}</div>`;
}
function draw(index) {
  pins.clear();
  send?.dispose();
  tracking.detach();
  send = null;
  window.onmessage = null;
  tracking.refresh();
  const road = mode === "road",
    fun = mode === "fun";
  $(".canvas").dataset.mode = mode;
  document
    .querySelectorAll("[data-map]")
    .forEach((btn) =>
      btn.setAttribute("aria-pressed", btn.dataset.map === mode),
    );
  $("#status").textContent = road
    ? "未接入道路规划或路况"
    : fun
      ? "趣味示意 · 非地理比例"
      : "换乘简图 · 非地理比例";
  $("#provider").hidden = !road || restricted;
  $("#provider").textContent = "配置高德";
  $(".zoom").hidden = road;
  $("#plus").hidden = $("#minus").hidden = false;
  const { points, W, H, lines, html } = diagram(rows, fun, esc);
  $("#atlas").innerHTML = road
    ? `<div class="offline"><svg width="68" height="66" viewBox="0 0 64 64"><path d="M7 15L24 8L41 16L57 9V48L41 55L24 47L7 54ZM24 8V47M41 16V55" stroke="#72ddff" fill="none" stroke-width="3"/></svg><b>尚未启用道路底图</b><small>${restricted ? "仅提供高德地点搜索，未启用实时道路图" : "配置高德，或点下方导航打开地图"}</small></div>`
    : rows.length
      ? html
      : "<h3>添加站点后，这里会生成路线</h3>";
  if (road) {
    recenter = () => {};
    pick(index, false);
    return;
  }
  let zoom = 1,
    left = 0,
    top = 0;
  const svg = $("#atlas svg");

  function dimensions() {
    const ratio = Math.max(1, svg.clientWidth) / Math.max(1, svg.clientHeight);
    return [Math.max(W, H * ratio) / zoom, Math.max(H, W / ratio) / zoom];
  }
  const clamp = (v, max) => (max < 0 ? max / 2 : Math.min(max, Math.max(0, v)));
  function apply() {
    if (!svg || !svg.clientWidth) return;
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
    svg.querySelectorAll("g[data-id]").forEach((g, i) => {
      g.onclick = () => pick(i, true);
      g.onkeydown = (e) => {
        if (e.key === "Enter") pick(i, true);
      };
    });
  }
  recenter = () => scale(zoom);
  pick(index, false);
  if (svg && svg.clientWidth) {
    const target = () =>
      Math.max(1, (H * svg.clientWidth) / (W * svg.clientHeight));
    scale(Math.min(target(), Math.max(1, lines / 2)));
  }
}
function pick(i, scroll) {
  const x = rows[i];
  if (!x) return;
  $("#details").hidden = x === upcoming(rows)[0];
  chosen = i;
  document
    .querySelectorAll(".row")
    .forEach((el) => el.classList.toggle("chosen", el.id === "row" + i));
  document
    .querySelectorAll("#atlas g[data-id]")
    .forEach((el, j) => el.classList.toggle("chosen", i === j));
  $("#details").innerHTML =
    `<div><small>${x.state || (x === upcoming(rows)[0] ? "当前" : "站点")} ${i + 1}　 /　 ${x.time}</small><b>${esc(x.place)}</b>${arrival(x)}${leg(x, i)}${selectedTrip()?.role !== "viewer" ? `<button data-resume="${i}">从这里继续</button>` : ""}</div>${nav(x)}导航</button>`;
  if (scroll) {
    const el = $("#row" + i);
    $("article").scrollTop = el.offsetTop;
  }
  if (send) {
    $("#proximity").textContent = "";
    send({ focus: i });
  } else recenter();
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
        "地点全名（含分店名或车站全称）",
        r.place,
        "text",
        "required",
      ) +
      '<details class="arrivalEdit" ' +
      (arrival(r) ? "open" : "") +
      "><summary>城市、地址和入口</summary>" +
      field("city", "所在城市", r.city, "text", 'maxlength="48"') +
      field("address", "街道和门牌", r.address, "text", 'maxlength="160"') +
      field(
        "entrance",
        "具体入口或落客点",
        r.entrance,
        "text",
        'maxlength="64" placeholder="如北广场 2 号进站口"',
      ) +
      field(
        "arrivalNote",
        "现场提醒（不发给地图）",
        r.arrivalNote,
        "text",
        'maxlength="160"',
      ) +
      "<small>同行成员可见。请勿填写门禁密码等敏感信息。</small></details>" +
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
        "可缩短休息",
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
      '<label>固定时限类型<select name="deadline">' +
      ["", "到站", "发车", "到最终目的地"]
        .map(
          (item) =>
            '<option value="' +
            item +
            '" ' +
            (r.deadline === item ? "selected" : "") +
            ">" +
            (item || "无") +
            "</option>",
        )
        .join("") +
      '</select></label><label><input type="checkbox" name="must" ' +
      (r.must ? "checked" : "") +
      "> 必去 · 保留全部时长</label>" +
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
              fixed: !!data.fixed || !!data.returnTrip || !!data.deadline,
              returnTrip: !!data.returnTrip,
              must: !!data.must,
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

  if (id === "pocket") return pocket();
  if (d.nav !== undefined) return navigateTo(+d.nav);
  if (d.resume !== undefined && selectedTrip()?.role !== "viewer") {
    const target = rows[Number(d.resume)];
    if (!target) return;
    if (target.state && !confirm("该站已处理。重新打开该站并从这里继续？"))
      return;
    save(
      {
        ...p,
        items: p.items.map((r) =>
          r.date !== day
            ? r
            : {
                ...r,
                resume: r === target,
                state: r === target ? "" : r.state,
              },
        ),
      },
      "从这里继续 · " + target.place,
    );
    return;
  }
  if (d.day) {
    day = d.day;
    render();
  }
  if (d.go) {
    pick(+d.go, false);
    if (screen !== "trip") {
      $('.dock [data-view="trip"]').click();
      pick(+d.go, false);
    }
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
    const x = d.act ? upcoming(rows)[0] : rows[d.reset ?? d.skip],
      state = d.act || (d.skip ? "跳过" : "");
    if (state === "跳过") {
      const locked = x.fixed || x.returnTrip || x.deadline || x.must;
      const after = rows.map((r) => (r === x ? { ...x, state } : r)),
        [now, next] = upcoming(after),
        info = timing(after);
      form.innerHTML =
        "<h3>" +
        (locked ? "保留关键站点" : "跳过这站？") +
        "</h3><p>" +
        esc(destination(x)) +
        "</p><p>" +
        (locked
          ? "固定交通、截止时间或必去站点不能直接跳过。请先核对计划。"
          : "接下来 · " +
            esc(now ? destination(now) : "本段结束") +
            "<br>下一站 · " +
            esc(next ? destination(next) : "无") +
            "<br>最晚安全出发 · " +
            esc(info.value) +
            "<br>" +
            esc(info.goals.join(" / ")) +
            "<br>原定时间不变，请重新核对交通耗时。") +
        '</p><div class="tools">' +
        (locked
          ? ""
          : '<button type="button" class="active" id="confirmSkip">确认跳过</button>') +
        '<button type="button" id="backTrip">返回行程</button></div>';
      if (!locked)
        $("#confirmSkip").onclick = () => {
          dialog.close();
          save(
            {
              ...p,
              items: p.items.map((r) => (r === x ? { ...x, state } : r)),
            },
            "跳过 · " + x.place,
          );
        };
      showSheet();
      return;
    }
    save(
      { ...p, items: p.items.map((i) => (i === x ? { ...x, state } : i)) },
      (state || "撤销") + " · " + x.place,
    );
  }

  if (id === "delay") {
    let proposal;
    modal(
      "延误预览",
      field(
        "minutes",
        "延误分钟数",
        "15",
        "number",
        'required min="1" max="720"',
      ) + '<p id="delayPreview" role="status"></p>',
      () => {
        if (!proposal) throw Error("请先解决冲突");
        save(
          {
            ...p,
            items: [...p.items.filter((r) => r.date !== day), ...proposal],
          },
          "确认延误调整",
        );
      },
    );
    const input = form.elements.minutes,
      apply = $("form .active");
    apply.textContent = "确认应用";
    input.oninput = () => {
      try {
        proposal = delay(rows, Number(input.value));
        const info = timing(proposal);
        $("#delayPreview").textContent =
          differences(rows, proposal).join("\n") +
          "\n" +
          info.goals.join(" / ") +
          "\n最晚安全出发（估算） " +
          info.value;
        apply.disabled = false;
      } catch (err) {
        proposal = null;
        apply.disabled = true;
        $("#delayPreview").textContent = err.message + " 原计划未变。";
      }
    };
    input.oninput();
  }
};
$("#theme").onclick = () => document.body.classList.toggle("night");
$("#importer").onclick = () => $("input[type=file]").click();
$("input[type=file]").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  if (session && !confirm("将 JSON 中的行程、账本和清单复制到当前账户？"))
    return;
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
function exportPlan(copy = p) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(copy, null, 2)], { type: "application/json" }),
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
    draw(chosen);
    return;
  }
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  modal(
    local ? "高德地图 · 本地调试" : "高德地图 · 需安全代理",
    "<p>保存即同意加载高德 SDK，并将当天 " +
      rows.length +
      " 个站点的城市、地点、地址和入口发给高德检索，不含现场提醒。仅展示首个匹配地点，请核对地点。密钥仅供本次视图使用，保存后断开道路底图。</p>" +
      field(
        "key",
        "Web 端 JS API Key",
        "",
        "password",
        "required autocomplete=off",
      ) +
      (local
        ? field(
            "secret",
            "安全密钥（已部署代理时留空）",
            "",
            "password",
            "autocomplete=off",
          )
        : "<small>仅填写浏览器端 Key，安全密钥由本站代理保管。</small>"),
    (options) => {
      if (!local) delete options.secret;
      if (!navigator.onLine) {
        alert("网络已断开，请使用简图");
        return;
      }
      const atlas = $("#atlas"),
        status = $("#status");
      status.textContent = "正在加载高德地图…";
      $("#provider").textContent = "断开地图";
      $(".zoom").hidden = false;
      $("#plus").onclick = () => send?.({ zoom: 1 });
      $("#minus").onclick = () => send?.({ zoom: -1 });
      $("#fit").onclick = () => send?.({ fit: true });
      atlas.innerHTML =
        '<iframe referrerpolicy="no-referrer" allow="geolocation &apos;none&apos;" title="高德地图" sandbox="allow-scripts"></iframe>';
      send = amap(
        $("iframe"),
        { ...options, places: rows.map(destination) },
        (i) => pick(i, true),
        (msg) => (status.textContent = msg),
        (i, pos) => pins.set(i, pos),
      );
      tracking.refresh();
    },
  );
  const fields = [...form.querySelectorAll("input")];
  dialog.addEventListener(
    "close",
    () => {
      for (const input of fields) input.value = "";
    },
    { once: true },
  );
}
$("#library").onclick = () => {
  form.innerHTML =
    "<h3>我的旅行</h3>" +
    db.list
      .map(
        (q, i) =>
          `<button type="button" class="trip" data-trip="${i}">${esc(q.title)}　${session ? (session.trips[i].role === "owner" ? "我的" : "共享 · " + roles[session.trips[i].role]) : ""}<small>${esc(q.city || "自由行")} · ${q.items[0]?.date || "待安排"} · ${q.items.length} 站</small></button>`,
      )
      .join("") +
    '<p>导出文件包含完整行程和账本，请妥善保管。</p><button type="button" id="close">关闭</button>';
  if (db.list.length) {
    const filter = document.createElement("input");
    filter.type = "search";
    filter.placeholder = "搜索旅行或目的地";
    filter.setAttribute("aria-label", filter.placeholder);
    form.querySelector("h3").after(filter);
    filter.oninput = () =>
      form
        .querySelectorAll(".trip")
        .forEach(
          (el) =>
            (el.hidden = !el.textContent
              .toLowerCase()
              .includes(filter.value.trim().toLowerCase())),
        );
  } else form.querySelector("h3").after("暂无旅行，可创建或接受邀请。");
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
$("header").hidden = false;
setInterval(tick, 10000);

matchMedia("(max-width:799px)").onchange = () => {
  if (!send && started) draw(chosen || 0);
};
