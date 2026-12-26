// Volatile, foreground-only session. Never writes coordinates to storage.
export function tracker(getFrame) {
  let watch = null,
    generation = 0,
    last = null,
    sharing = false,
    follow = false,
    notice = "",
    expiry;
  const $ = (s) => document.querySelector(s);
  function refresh() {
    if (!$("#locate")) return;
    const active = watch !== null;
    $("#locate").textContent = active ? "停止定位" : "◎ 开始实时定位";
    $("#locate").classList.toggle("recording", active);
    $("#pause").hidden = !active;
    $("#follow").hidden = !active || !getFrame();
    $("#follow").textContent = sharing ? "暂停跟随" : "跟随位置";
    $("#geo").textContent = notice;
    $("#geo").title = notice;
  }
  function detach() {
    if (sharing)
      notice = notice.replace(/^已同意共享至高德|^共享至高德/, "仅本页");
    sharing = follow = false;
    getFrame()?.({ clear: true });
    if ($("#proximity")) $("#proximity").textContent = "";
  }
  function stop(msg = watch === null ? "" : "已停止定位") {
    generation++;
    if (watch !== null) navigator.geolocation?.clearWatch(watch);
    clearTimeout(expiry);
    watch = null;
    last = null;
    notice = msg;
    detach();
    refresh();
  }
  function transmit() {
    if (sharing && last) {
      $("#proximity").textContent = "";
      getFrame()?.({ ...last, follow });
    }
  }
  function toggle() {
    if (watch !== null) return stop();
    if (!navigator.geolocation || !window.isSecureContext)
      return stop("定位不可用，请使用 HTTPS 并检查权限。");
    const session = ++generation;
    notice = "正在申请定位，仅在本页使用…";
    try {
      watch = navigator.geolocation.watchPosition(
        ({ coords: c, timestamp }) => {
          if (generation !== session) return;
          if (Date.now() - timestamp > 60000)
            return stop("定位已过期，请重新开启");
          const angle = Number.isFinite(c.heading)
            ? Math.round(c.heading)
            : null;
          last = {
            gps: [c.longitude, c.latitude],
            accuracy: c.accuracy,
            angle,
          };
          notice = [
            sharing ? "共享至高德" : "仅本页",
            new Date(timestamp).toLocaleTimeString("zh-CN"),
            c.latitude.toFixed(5) + ", " + c.longitude.toFixed(5),
            "±" + Math.ceil(c.accuracy) + " m",
            angle === null ? "" : "航向 " + angle + "°",
            c.accuracy > 50 ? "精度低，勿据此判断到站" : "",
          ]
            .filter(Boolean)
            .join(" · ");
          refresh();
          transmit();
          clearTimeout(expiry);
          expiry = setTimeout(
            () => stop("位置已过期，请重新定位"),
            Math.max(1, timestamp + 60000 - Date.now()),
          );
        },
        (err) => {
          if (generation === session)
            stop(
              err.code === 1
                ? "定位不可用或未获授权，仍可查看路线。"
                : "定位暂时不可用，请检查信号后重试。",
            );
        },
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
      );
      refresh();
    } catch {
      stop("定位不可用，请检查浏览器权限。");
    }
  }
  function bind() {
    $("#locate").onclick = toggle;
    $("#pause").onclick = () => stop("定位已暂停，再次开启可恢复。");
    $("#follow").onclick = () => {
      if (sharing) {
        detach();
        refresh();
        return;
      }
      if (
        !confirm(
          "持续向高德发送当前 GPS 坐标进行地图转换？停止定位、切换地图或离开页面即结束共享。",
        )
      )
        return;
      sharing = follow = true;
      notice = "已同意共享至高德 · " + notice.replace("仅本页 · ", "");
      transmit();
      refresh();
    };
    refresh();
  }
  addEventListener("pagehide", () => stop());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && watch !== null) stop("页面已隐藏，定位已停止。");
  });
  return { bind, stop, detach, refresh };
}
