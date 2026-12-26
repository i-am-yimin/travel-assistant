import { upcoming } from "./model.js";
// Hand-drawn landmarks in a non-geographic, serpentine itinerary.
const roofs =
  '<path fill="#f4734f" d="M-24 -6Q-9 -5 0 -17Q10 -6 24 -6L20 0H-20Z"/>';
function scene(r) {
  const name = r.place + " " + r.mode;
  const building = /寺|庙|塔|祠|宫/.test(name)
    ? '<path fill="#fff4c2" d="M-16 20V-16H16V20Z"/><path d="M-9 20V3H8V20M0 -34V-22"/>' +
      roofs +
      '<g transform="translate(0 -14) scale(.78)">' +
      roofs +
      "</g>"
    : /站|铁路|机场|地铁|公交/.test(name)
      ? '<path d="M-5 17L-14 27M5 17L14 27"/><rect x="-19" y="-26" width="38" height="46" rx="11" fill="#7bc3ff"/><rect x="-14" y="-17" width="28" height="17" rx="4" fill="white"/><path d="M0 -17V0M-12 9h5M7 9h5M-5 -22H5"/>'
      : /餐|饭|粽|鸭|店|奶茶|馆|小吃/.test(name)
        ? '<path fill="#ffab67" d="M-25 -4H25Q21 20 0 20Q-21 20 -25 -4Z"/><path d="M-6 -4L18 -29M4 -4L27 -25M-15 -10q-6 -6 0 -14M-8 20H8"/><path stroke="white" d="M-15 4Q-2 15 14 4"/>'
        : /街|巷|路|市|园区/.test(name)
          ? '<path fill="#ffcd85" d="M-20 19V-21H20V19Z"/><path fill="#f98794" d="M-20 -21H20L25 -4H-25Z"/><path d="M-10 -21L-13 -4M0 -21V-4M10 -21L13 -4M-12 19V4H1V19M7 3H15V11H7Z"/>'
          : /拍照|摄影/.test(name)
            ? '<rect fill="#fc8da5" x="-25" y="-15" width="50" height="34" rx="6"/><path fill="white" d="M-8 -15V-22H7V-15M13 -9H19"/><circle fill="#99e3ed" r="10"/>'
            : '<path fill="#75c996" d="M-26 12L-8 -20L13 12Z"/><path fill="#ffda7b" d="M-7 13L12 -11L29 13Z"/><circle cx="15" cy="-22" r="7" fill="#ff9361"/>';
  return (
    '<g class="picture" stroke="#473f53" fill="#fff6ce" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><ellipse cy="23" rx="44" ry="13" fill="#abdc93"/><path stroke="#467554" d="M-32 21l-3 -6m3 6l3 -5M32 22l4 -6"/>' +
    building +
    "</g>"
  );
}
export function diagram(rows, fun, esc) {
  const cols = Math.min(rows.length || 1, innerWidth < 800 ? 2 : 4);
  const lines = Math.ceil(rows.length / cols) || 1;
  const W = cols * 184,
    H = lines * 150;
  const points = rows.map((x, i) => {
    const line = Math.floor(i / cols);
    return [
      (line % 2 ? cols - 1 - (i % cols) : i % cols) * 184 + 92,
      55 + line * 150 + (fun ? (i % 2 ? -9 : 10) : 0),
    ];
  });
  const active = rows.indexOf(upcoming(rows)[0]);
  const link = points
    .slice(1)
    .map(([x, y], i) => {
      const [a, b] = points[i];
      const color = rows[i].state
        ? "#94a5b4"
        : {
            铁路: "#7650cc",
            步行: "#139678",
            地铁: "#2261ee",
            公交: "#078eaf",
            打车: "#e67622",
          }[rows[i].mode] || "#3886d8";
      const d = fun
        ? "M" +
          a +
          " " +
          b +
          " Q" +
          ((x + a) / 2 + 36) +
          " " +
          ((y + b) / 2 - 42) +
          " " +
          x +
          " " +
          y
        : x === a
          ? "M" + a + " " + b + "h" + (x > W / 2 ? 77 : -77) + "v150H" + x
          : "M" + a + " " + b + "H" + x;
      return `<path d="${d}" fill="none" stroke="${fun ? "#fff6ce" : "white"}" stroke-width="14" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${fun ? "#996039" : color}" stroke-width="${fun ? 4 : 7}" stroke-linejoin="round" stroke-dasharray="${fun ? "5 8" : rows[i].mode === "步行" ? "10 5" : "none"}"/>`;
    })
    .join("");
  const stations = points
    .map(([a, b], i) => {
      const r = rows[i],
        transfer = i > 0 && r.mode && r.mode !== rows[i - 1].mode;
      const legend =
        r.state ||
        (i === active ? "当前" : r.fixed ? "固定" : transfer ? "换乘" : "");
      const line = fun
        ? legend + " " + r.time
        : (r.fixed ? "固 " : "") +
          r.time +
          " " +
          (r.mode || "") +
          (r.duration ? r.duration + "分" : "");
      return `<g role="button" tabindex="0" aria-label="${esc(r.place)}" data-id="${i}" class="${r.state ? "past" : i === active ? "now" : ""}" transform="translate(${a} ${b})">
${fun ? scene(r) : transfer ? '<circle r="28" class="transfer"/>' : ""}
<g class="badge" transform="translate(${fun ? "-36 -16" : "0 0"})"><circle r="${fun ? 15 : 20}"/><text y="6">${r.state === "完成" ? "✓" : r.state === "跳过" ? "–" : i + 1}</text></g>
${!fun && legend ? `<text y="-33" class="caption">${legend}</text>` : ""}
<text y="56" class="label">${esc(r.place.slice(0, 8))}</text><text y="78" class="caption">${esc(line)}</text></g>`;
    })
    .join("");
  return {
    points,
    W,
    H,
    lines,
    html: `<svg viewBox="0 0 ${W} ${H}" aria-label="可缩放路线">${link + stations}</svg>`,
  };
}
