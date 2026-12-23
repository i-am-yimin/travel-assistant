import { api, host } from "./api.js";
import http from "node:http";
import { readFile } from "node:fs/promises";
const port = Number(process.env.PORT || 4173);
const types = new Map(
  Object.entries({
    "/": "text/html",
    "/providers.js": "text/javascript",
    "/map.js": "text/javascript",
    "/map.html": "text/html",
    "/style.css": "text/css",
    "/art.js": "text/javascript",
    "/tracking.js": "text/javascript",
    "/ledger.js": "text/javascript",
    "/journey.js": "text/javascript",
    "/app.js": "text/javascript",
    "/model.js": "text/javascript",
    "/account.js": "text/javascript",
  }),
);
http
  .createServer(async (req, res) => {
    const path = req.url;
    if (req.headers.host !== host) {
      res.writeHead(403).end();
      return;
    }
    if (path.startsWith("/api/")) return api(req, res);
    if (!types.has(path) || req.method !== "GET") {
      res.writeHead(404).end();
      return;
    }
    try {
      const body = await readFile(
        path === "/" ? "index.html" : path.slice(1),
        "utf8",
      );
      res
        .writeHead(200, {
          "Content-Type": types.get(path) + "; charset=utf-8",
          "Cache-Control": "no-store",
          "Cross-Origin-Resource-Policy":
            path === "/map.js" ? "cross-origin" : "same-origin",
          "Content-Security-Policy":
            path === "/map.html"
              ? "default-src 'self' https://*.amap.com https://*.autonavi.com data: blob:; script-src 'self' https://*.amap.com https://*.autonavi.com 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline' 'self' https://*.amap.com; frame-ancestors 'self'"
              : "default-src 'self'; connect-src 'self' https://geocoding-api.open-meteo.com https://api.open-meteo.com; frame-ancestors 'none'; base-uri 'none'",
          "Referrer-Policy": "no-referrer",
        })
        .end(body.replace(/^\uFEFF/, ""));
    } catch {
      res.writeHead(404).end();
    }
  })
  .listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
