export const categories = ["餐饮", "交通", "门票", "住宿", "购物", "其他"];
const max = 999999999;
export const format = (cents) =>
  (cents < 0 ? "-" : "") +
  Math.floor(Math.abs(cents) / 100) +
  "." +
  String(Math.abs(cents) % 100).padStart(2, "0");
export function amount(raw) {
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(raw))
    throw Error("请输入大于零的金额，最多七位整数、两位小数");
  const [a, b = ""] = raw.split(".");
  const value = Number(a) * 100 + Number(b.padEnd(2, "0"));
  if (!value) throw Error("金额必须大于零");
  return value;
}
function validMoney(n) {
  return Number.isSafeInteger(n) && n > 0 && n <= max;
}
export function accounts({ limit = null, expenses = [] }) {
  if (
    (limit !== null && !validMoney(limit)) ||
    !Array.isArray(expenses) ||
    expenses.length > 10000
  )
    throw Error("账本格式错误");
  return {
    limit,
    expenses: expenses.map(
      ({ cents, category, date, time, place, payer, people, memo }) => {
        if (
          !validMoney(cents) ||
          !categories.includes(category) ||
          ![date, time, place, payer, memo].every(
            (x) => typeof x === "string" && x.length <= 500,
          ) ||
          !/^\d{4}-\d\d-\d\d$/.test(date) ||
          new Date(date).toISOString().slice(0, 10) !== date ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
          !Number.isInteger(people) ||
          people < 1 ||
          people > 999
        )
          throw Error("请检查账单金额、日期与分摊人数");
        return { cents, category, date, time, place, payer, people, memo };
      },
    ),
  };
}
export const total = (list) => list.reduce((n, item) => n + item.cents, 0);
export function split(cents, n) {
  const base = Math.floor(cents / n),
    extra = cents % n;
  return n < 2
    ? ""
    : extra
      ? extra +
        " 人各 ¥" +
        format(base + 1) +
        "，" +
        (n - extra) +
        " 人各 ¥" +
        format(base)
      : n + " 人均 ¥" + format(base);
}
export function wallet({
  p,
  day,
  rows,
  save,
  esc,
  field,
  modal,
  dialog,
  form,
}) {
  const expenses = p.expenses || [];
  const sum = total(expenses),
    daily = total(expenses.filter((x) => x.date === day));
  const $ = (s) => document.querySelector(s);
  const money = (n) => "¥" + format(n);
  const buttons =
    '<button id="quick">记一笔</button><button id="book">账本<span> · 当日 ' +
    money(daily) +
    "</span></button>";
  $("#wallet").innerHTML = buttons;
  function edit(index) {
    const x = expenses[index] || {};
    const date = x.date || day;
    const time =
      x.time || new Date(Date.now() + 28800000).toISOString().slice(11, 16);
    const places = [
      ...new Set([x.place, ...p.items.map((i) => i.place)].filter(Boolean)),
    ];
    modal(
      x.cents ? "编辑支出" : "记一笔 · " + esc(p.title),
      field(
        "amount",
        "实付金额（人民币）",
        x.cents ? format(x.cents) : "",
        "text",
        'autofocus inputmode="decimal" placeholder="0.00" required maxlength=10',
      ) +
        '<label>分类<select name="category">' +
        categories
          .map(
            (c) =>
              "<option " +
              ((x.category || "其他") === c ? "selected" : "") +
              ">" +
              c +
              "</option>",
          )
          .join("") +
        "</select></label>" +
        '<div class="pair">' +
        field("date", "消费日期", date, "date", "required") +
        field("time", "北京时间", time, "time", "required") +
        "</div>" +
        "<details " +
        (x.cents ? "open" : "") +
        '><summary>站点、付款人、分摊和备注</summary><label>关联地点<select name="place"><option value="">不关联</option>' +
        places
          .map(
            (s) =>
              "<option " +
              (s === x.place ? "selected" : "") +
              ">" +
              esc(s) +
              "</option>",
          )
          .join("") +
        "</select></label>" +
        '<div class="pair">' +
        field("payer", "付款人", x.payer || "我", "text", "maxlength=100") +
        field(
          "people",
          "分摊人数",
          String(x.people || 1),
          "number",
          "required min=1 max=999",
        ) +
        "</div>" +
        field("memo", "备注", x.memo, "text", "maxlength=500") +
        "</details>" +
        (x.cents
          ? '<button type="button" id="deleteBill">删除这笔支出</button>'
          : ""),
      ({ amount: raw, people, ...data }) => {
        const list = expenses.slice();
        list[index ?? list.length] = {
          ...data,
          cents: amount(raw.trim()),
          people: Number(people),
        };
        save({ ...p, expenses: list }, x.cents ? "修改支出" : "新增支出");
      },
    );
    if (x.cents)
      $("#deleteBill").onclick = () => {
        if (confirm("删除 " + x.date + " " + money(x.cents) + " 的支出？")) {
          save(
            { ...p, expenses: expenses.filter((_, i) => i !== index) },
            "删除支出",
          );
          dialog.close();
        }
      };
  }
  function book() {
    const balance =
      p.limit == null
        ? "未设上限"
        : (sum > p.limit ? "超支 " : "剩余 ") + money(Math.abs(p.limit - sum));
    form.innerHTML = `<div class="heading"><h3>旅行账本</h3><button type="button" id="close">关闭</button></div>
<small>${esc(p.title)} · ${day} 支出 ${money(daily)}</small><div class="billTotal">总支出 <b>${money(sum)}</b>${balance}</div>
<p>预算说明 · ${esc(p.budget || "未填写")}<br>核算上限 · ${p.limit ? money(p.limit) : "未设置"}</p>
<div class="tools"><button type="button" id="limit">设置预算上限</button><button type="button" id="newBill" class="active">＋ 记一笔</button></div>
<h4>全程分类</h4>${categories
      .map((c) => {
        const v = total(expenses.filter((x) => x.category === c));
        return v
          ? `<div class="chart">${c}<progress max="${sum}" value="${v}"></progress>${money(v)}</div>`
          : "";
      })
      .join("")}
${expenses.length ? "<h4>消费明细 · 点击编辑</h4>" : "<p>还没有支出。计划预算不会自动入账。</p>"}
${expenses
  .map((x, i) => ({ ...x, i }))
  .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
  .map(
    (x) =>
      `<button class="bill" type="button" data-bill="${x.i}"><b>${x.category}　${money(x.cents)}</b> · ${esc(x.payer || "未填写")}<small>${x.date} ${x.time}　${esc(x.place)} ${esc(x.memo)}<br>${split(x.cents, x.people)}</small></button>`,
  )
  .join("")}`;
    form.onsubmit = (e) => e.preventDefault();
    $("#close").onclick = () => dialog.close();
    $("#limit").onclick = () => {
      dialog.close();
      modal(
        "人民币预算上限",
        field(
          "limit",
          "仅用于对比实际开销，留空清除",
          p.limit ? format(p.limit) : "",
          "text",
          'inputmode="decimal"',
        ),
        (d) =>
          save(
            { ...p, limit: d.limit ? amount(d.limit) : null },
            "调整预算上限",
          ),
      );
    };
    $("#newBill").onclick = () => {
      dialog.close();
      edit();
    };
    if (document.body.classList.contains("viewer"))
      form
        .querySelectorAll("[data-bill]")
        .forEach((btn) => (btn.disabled = true));
    else
      form.querySelectorAll("[data-bill]").forEach(
        (btn) =>
          (btn.onclick = () => {
            dialog.close();
            edit(Number(btn.dataset.bill));
          }),
      );
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  $("#quick").onclick = () => edit();
  $("#book").onclick = book;
}
