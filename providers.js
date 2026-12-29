async function json(url, params) {
  const response = await fetch(url + "?" + new URLSearchParams(params), {
    credentials: "omit",
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw Error("天气服务不可用");
  return response.json();
}
export async function forecast(city, date) {
  const { results } = await json(
    "https://geocoding-api.open-meteo.com/v1/search",
    { name: city, language: "zh", count: 5 },
  );
  if (!results?.length) throw Error("未找到城市，请试试拼音");
  const choices = results.map((x) =>
    [x.name, x.admin1, x.country].filter(Boolean).join(" · "),
  );
  const choice = prompt(
    "选择城市编号，确认向 Open-Meteo 发送该城市中心坐标和日期\n" +
      choices.map((x, i) => i + 1 + "  " + x).join("\n"),
    "1",
  );
  const pos = results[Number(choice) - 1];
  if (!pos) throw Error("未选择城市");
  const { daily: d } = await json("https://api.open-meteo.com/v1/forecast", {
    latitude: pos.latitude,
    longitude: pos.longitude,
    start_date: date,
    end_date: date,
    timezone: "Asia/Shanghai",
    daily:
      "temperature_2m_min,temperature_2m_max,precipitation_probability_max,wind_speed_10m_max",
  });
  if (
    d?.time?.[0] !== date ||
    ![
      d.temperature_2m_min[0],
      d.temperature_2m_max[0],
      d.precipitation_probability_max[0],
      d.wind_speed_10m_max[0],
    ].every(Number.isFinite)
  )
    throw Error("暂无完整预报");
  return {
    date,
    city: choices[choice - 1],
    temp: d.temperature_2m_min[0] + " ~ " + d.temperature_2m_max[0],
    rain: String(d.precipitation_probability_max[0]),
    wind: String(d.wind_speed_10m_max[0]),
    updated: new Date().toLocaleString("zh-CN"),
    source: "Open-Meteo",
  };
}
export function amap(frame, options, onPick, status, pin) {
  let timeout = setTimeout(() => status("地图连接超时，请切回示意图"), 15000);
  const send = (data) => frame.contentWindow?.postMessage(data, "*");
  frame.onload = () => {
    frame.onload = null;
    send(options);
  };
  send.dispose = () => {
    clearTimeout(timeout);
    frame.onload = null;
  };
  frame.src = "/map.html";
  window.onmessage = (e) => {
    if (!frame.isConnected || e.source !== frame.contentWindow || !e.data)
      return;
    clearTimeout(timeout);
    if (
      Number.isInteger(e.data.pick) &&
      e.data.pick >= 0 &&
      e.data.pick < options.places.length
    ) {
      onPick(e.data.pick);
      if (
        e.data.name &&
        confirm(
          "核对第 " +
            (e.data.pick + 1) +
            " 站：" +
            options.places[e.data.pick] +
            "\n高德候选：" +
            e.data.name +
            " " +
            e.data.address +
            "。确定为目标地点？仅在共享位置时估算直线距离。",
        )
      ) {
        const pos = e.data.position;
        if (
          Array.isArray(pos) &&
          pos.length === 2 &&
          pos.every(Number.isFinite) &&
          Math.abs(pos[0]) <= 180 &&
          Math.abs(pos[1]) <= 90
        )
          pin(e.data.pick, pos);
        send({ verify: e.data.pick });
      }
    }
    if (e.data.proximity)
      document.querySelector("#proximity").textContent = e.data.proximity;
    if (e.data.status) status(e.data.status);
  };
  return send;
}
export function risk(x, next) {
  if (
    !next ||
    next.state === "跳过" ||
    x.state === "跳过" ||
    (!x.duration && !x.actual && !x.wait)
  )
    return "";
  const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const buffer =
    minutes(next.time) -
    minutes(x.time) -
    Number(x.actual || x.duration) -
    Number(x.wait);
  return buffer < 0
    ? "超出 " + -buffer + " 分钟"
    : next.fixed && buffer < 15
      ? "固定站仅余 " + buffer + " 分钟"
      : "余量 " + buffer + " 分钟";
}
