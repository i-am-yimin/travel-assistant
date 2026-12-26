// Isolated map frame. Only selected place names and explicitly shared coordinates enter this context.
const notify = (status) => parent.postMessage({ status }, "*");
let serial = 0,
  me,
  selected,
  verified,
  fix;
let map,
  markers = [],
  started = false;
window.onmessage = async (e) => {
  if (e.source !== parent || e.origin !== location.origin) return;
  const { key, secret, places, focus, fit, gps } = e.data;
  if (!key) {
    if (Number.isInteger(e.data.verify) && e.data.verify === selected) {
      verified = selected;
      distance();
      return;
    }
    if (e.data.clear) {
      serial++;
      me?.setMap(null);
      me = null;
      fix = null;
      verified = null;
      return;
    }
    if (!map) return;
    if (e.data.zoom) map.setZoom(map.getZoom() + e.data.zoom);
    if (Number.isInteger(focus) && selected !== focus) {
      selected = focus;
      verified = null;
    }
    if (fit) map.setFitView();
    if (markers[focus]) map.setZoomAndCenter(15, markers[focus].getPosition());

    if (gps) {
      const token = ++serial;
      AMap.convertFrom(gps, "gps", (state, r) => {
        if (token !== serial) return;
        if (state !== "complete" || !r.locations?.length) {
          fix = null;
          me?.setMap(null);
          me = null;
          return notify("定位转换失败");
        }
        const point = r.locations[0];
        fix = { point, accuracy: e.data.accuracy, at: Date.now() };
        if (!me)
          me = new AMap.Marker({
            map,
            position: point,
            zIndex: 220,
            content: '<div id="me">●</div>',
          });
        else me.setPosition(point);
        const icon = document.querySelector("#me");
        if (icon) {
          icon.textContent = e.data.angle === null ? "●" : "▲";
          icon.style.transform = "rotate(" + (e.data.angle || 0) + "deg)";
        }
        if (e.data.follow) map.setZoomAndCenter(16, point);
        distance();
      });
    }
    return;
  }
  if (started) return;
  started = true;
  if (secret && !["localhost", "127.0.0.1"].includes(location.hostname))
    return notify("生产环境须配置服务端代理");
  window._AMapSecurityConfig =
    secret && ["localhost", "127.0.0.1"].includes(location.hostname)
      ? { securityJsCode: secret }
      : { serviceHost: location.origin + "/_AMapService" };
  const script = document.createElement("script");
  script.src =
    "https://webapi.amap.com/maps?v=2.0&key=" +
    encodeURIComponent(key) +
    "&plugin=AMap.PlaceSearch";
  script.onerror = () => notify("加载失败，请检查网络和密钥");
  script.onload = async () => {
    try {
      map = new AMap.Map("map", { zoom: 11, viewMode: "2D" });
      const finder = new AMap.PlaceSearch({ pageSize: 1 });
      const path = [];
      for (const [i, name] of places.entries()) {
        const poi = await new Promise((resolve) => {
          const timer = setTimeout(() => resolve(null), 5000);
          finder.search(name, (s, r) => {
            clearTimeout(timer);
            resolve(r?.poiList?.pois?.[0]);
          });
        });
        if (poi?.location) {
          const marker = new AMap.Marker({
            map,
            position: poi.location,
            title: poi.name,
            label: { content: String(i + 1) },
          });
          marker.on("click", () => {
            selected = i;
            verified = null;
            parent.postMessage(
              {
                pick: i,
                position: [poi.location.lng, poi.location.lat],
                name: poi.name,
                address: typeof poi.address === "string" ? poi.address : "",
              },
              "*",
            );
            notify(i + 1 + " · " + poi.name + " · 首个匹配，请核对");
          });
          markers[i] = marker;
          path.push(poi.location);
        }
        notify(
          "已匹配 " + path.length + " / " + places.length + " · 首个结果需核对",
        );
        await new Promise((resolve) => setTimeout(resolve, 550));
      }
      if (path.length) map.setFitView();
      else notify("无匹配，请检查网络、授权和地点名称");
    } catch {
      notify("地图不可用，请检查授权或切回示意图");
    }
  };
  document.head.append(script);
};

function distance() {
  if (
    !fix ||
    Date.now() - fix.at > 60000 ||
    verified == null ||
    verified !== selected ||
    !markers[selected]
  )
    return;
  let msg = "定位精度不足，无法判断到达";
  if (Number.isFinite(fix.accuracy) && fix.accuracy <= 50) {
    const meters = fix.point.distance(markers[selected].getPosition());
    if (Number.isFinite(meters))
      msg =
        "距已核对站点直线约 " +
        Math.round(meters) +
        " 米" +
        (meters + fix.accuracy <= 100 ? " · 可能到达，请自行确认" : "");
  }
  parent.postMessage({ proximity: msg }, "*");
}
