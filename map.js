// Isolated map frame. Only selected place names and explicitly shared coordinates enter this context.
const notify = (status) => parent.postMessage({ status }, "*");
let map,
  markers = [],
  started = false;
window.onmessage = async (e) => {
  if (e.source !== parent || e.origin !== location.origin) return;
  const { key, secret, places, focus, fit, gps } = e.data;
  if (!key) {
    if (!map) return;
    if (fit) map.setFitView();
    if (markers[focus]) map.setZoomAndCenter(15, markers[focus].getPosition());
    if (gps)
      AMap.convertFrom(gps, "gps", (state, r) => {
        if (state !== "complete" || !r.locations?.length)
          return notify("定位转换失败");
        new AMap.Marker({
          map,
          position: r.locations[0],
          label: { content: "我的位置" },
        });
        map.setZoomAndCenter(15, r.locations[0]);
      });
    return;
  }
  if (started) return;
  started = true;
  if (secret && !["localhost", "127.0.0.1"].includes(location.hostname))
    return notify("生产环境须配置服务端代理");
  window._AMapSecurityConfig = secret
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
            parent.postMessage({ pick: i }, "*");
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
      if (path.length > 1)
        new AMap.Polyline({
          map,
          path,
          strokeColor: "#2163ee",
          strokeStyle: "dashed",
        });
      if (path.length) map.setFitView();
      else notify("无匹配，请检查网络、授权和地点名称");
    } catch {
      notify("地图不可用，请检查授权或切回示意图");
    }
  };
  document.head.append(script);
};
