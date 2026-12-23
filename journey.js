import { delay } from "./model.js";
import { total, format } from "./ledger.js";
export function landscape() {
  return `<svg class="landscape" viewBox="0 0 840 360" preserveAspectRatio="xMidYMid slice" aria-label="海湾日出插画" role="img">
<defs><linearGradient id="coverSky" x2="0" y2="1"><stop stop-color="#99cada"/><stop offset="1" stop-color="#ffe6be"/></linearGradient><linearGradient id="sea" x2="0" y2="1"><stop stop-color="#a6d5ce"/><stop offset="1" stop-color="#428a9c"/></linearGradient></defs>
<path fill="url(#coverSky)" d="M0 0H840V240H0Z"/><circle cx="533" cy="123" r="52" fill="#fff4cd"/>
<path fill="#87adb4" d="M0 120Q150 37 285 168T550 176Q685 89 840 104V250H0"/>
<path fill="#508995" d="M0 120Q120 85 215 162L326 222H0M840 97Q670 128 633 170L516 230H840"/>
<path fill="url(#sea)" d="M0 211H840V360H0Z"/>
<path fill="#285c6b" d="M0 155Q142 136 237 226L328 236H0M840 115Q746 133 714 197L600 222H840"/>
<path stroke="#fff1c4" opacity=".85" stroke-width="3" stroke-linecap="round" d="M492 219h80m-65 9h40m-61 9h83m-48 12h27m-58 18h21m25 21h39m-54 18h19M308 259h49m-152 25h53m329-42h41"/>
<path d="M362 256H441L429 267H373Z" fill="#754231"/><path fill="#fff9e8" d="M408 177V251H368ZM416 196L438 250H416Z"/><path fill="#efd9b4" d="M408 180V251H399Z"/>
<path stroke="#315564" stroke-width="3" fill="none" d="M310 83q10 -4 18 4q5 -12 17 -11m-65 32q7 -2 12 4q3 -7 12 -8m64 -46q7 -2 13 4q5 -9 13 -8"/>
<path fill="#174555" d="M0 237Q121 218 197 310L362 360H0M840 242Q660 253 593 360H840"/>
<path fill="#0e3344" d="M0 286L271 360H0M840 267Q783 329 700 330L628 360H840"/>
</svg>`;
}
const essentials = [
  "核对日期、车次与购票状态",
  "携带证件与必要药品",
  "手机、充电线和移动电源",
  "复查天气、雨具和舒适鞋履",
  "保存返程信息与联络方式",
];
let undo;
export function tools({ p, day, rows, modal, form, dialog, save, esc }) {
  const $ = (s) => document.querySelector(s);
  const checks = p.checks || [];
  $("#check").onclick = () =>
    modal(
      "出发前检查",
      essentials
        .map(
          (s, i) =>
            `<label class="check"><input type="checkbox" name="${i}" ${checks.includes(i) ? "checked" : ""}> ${s}</label>`,
        )
        .join(""),
      (values) =>
        save({ ...p, checks: Object.keys(values).map(Number) }, "行前检查"),
    );
  $("#offline").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          "\uFEFF" +
            [
              p.title,
              p.memo,
              "均为计划，请自行核对车票和活动。北京时间。",
              ...p.items.map((x) =>
                [
                  x.date,
                  x.time,
                  x.fixed ? "固定" : "",
                  x.place,
                  x.mode,
                  x.note,
                  x.state,
                ].join(" "),
              ),
            ].join("\r\n"),
        ],
        { type: "text/plain;charset=utf-8" },
      ),
    );
    a.download = "itinerary.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $("#review").onclick = () => {
    form.innerHTML = `<h3>旅程回顾</h3><h2>${esc(p.title)}</h2><p>完成 ${p.items.filter((x) => x.state === "完成").length} / ${p.items.length} 站 · 跳过 ${p.items.filter((x) => x.state === "跳过").length} 站</p><h3>实付 ¥${format(total(p.expenses || []))}</h3><p>${p.expenses?.length || 0} 笔支出 · 仅统计本机录入</p><button type="button" id="close">关闭</button>`;
    form.onsubmit = (e) => e.preventDefault();
    $("#close").onclick = () => dialog.close();
    dialog.showModal();
  };
  const actions = {
    下雨: [15, "先避雨，推迟户外安排。查看天气后再决定是否跳过露天项目。"],
    排队: [20, "给排队留 20 分钟，超过预期可取消本次等待。"],
    晚点: [30, "给换乘多留 30 分钟，重新核实票务与检票截止时间。"],
    累了: [25, "预留 25 分钟休息，减少接下来的步行。"],
  };
  $("#adjust").onclick = () => {
    let replacement, reason;
    modal(
      "临时调整",
      '<div class="tools">' +
        Object.keys(actions)
          .map(
            (k) =>
              '<button type="button" data-case="' + k + '">' + k + "</button>",
          )
          .join("") +
        '</div><p id="preview">选择情况预览建议。固定时间不会改变。</p>',
      () => {
        if (!replacement) throw Error("请先选择可行方案");
        undo = { before: p.items, day };
        save(
          {
            ...p,
            items: [...p.items.filter((x) => x.date !== day), ...replacement],
          },
          reason,
        );
      },
    );
    const apply = $("form .active");
    apply.disabled = true;
    apply.textContent = "确认应用";
    form.querySelectorAll("[data-case]").forEach(
      (b) =>
        (b.onclick = () => {
          const [mins, text] = actions[b.dataset.case];
          reason = b.dataset.case + " · 顺延 " + mins + " 分钟";
          const preview = $("#preview");
          const anchor = rows.find((x) => x.fixed && !x.state);
          try {
            if (!rows.some((x) => !x.state)) throw Error("没有待处理站点");
            replacement = delay(rows, mins);
            const changes = replacement.flatMap((x, i) =>
              x.time === rows[i].time
                ? []
                : [x.place + "　" + rows[i].time + " → " + x.time],
            );
            const fixed = replacement.findIndex((x) => x.fixed && !x.state);
            let gap = "";
            if (fixed > 0) {
              const toMin = (t) => +t.slice(0, 2) * 60 + Number(t.slice(3));
              const prev = replacement[fixed - 1];
              const left =
                toMin(anchor.time) -
                toMin(prev.time) -
                Number(prev.actual || prev.duration || 0) -
                Number(prev.wait || 0);
              if (left < 0)
                throw Error("预计耗时会冲突，请缩短或跳过可选项目。");
              gap =
                "\n距固定点余量 " + left + " 分钟（未填耗时按零计算，请复核）";
            }
            preview.textContent = [
              text,
              ...changes,
              anchor
                ? "固定 " + anchor.time + " " + anchor.place + " 保持不变" + gap
                : "当天无后续固定点，注意返程",
            ].join("\n");
            apply.disabled = false;
          } catch (err) {
            replacement = null;
            apply.disabled = true;
            preview.textContent =
              text +
              "\n" +
              err.message +
              (anchor
                ? "\n守住 " +
                  anchor.time +
                  " " +
                  anchor.place +
                  "，建议手动调整。"
                : "");
          }
        }),
    );
  };
  $("#undo").hidden = !(undo && undo.after === p && undo.day === day);
  $("#undo").onclick = () => {
    if (undo?.after === p) {
      const items = undo.before;
      undo = null;
      save({ ...p, items }, "撤销调整");
    }
  };
  if (undo && !undo.after) {
    undo.after = p;
    $("#undo").hidden = false;
  }
}
