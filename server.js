import {
  pageAccess,
  api,
  host,
  production,
  checkHealth,
  config,
} from "./api.js";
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
    "/shell.js": "text/javascript",
    "/gate.js": "text/javascript",
    "/app.js": "text/javascript",
    "/model.js": "text/javascript",
    "/account.js": "text/javascript",
  }),
);
http
  .createServer(async (req, res) => {
    const start = Date.now();
    const path = req.url;
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Permissions-Policy",
      "geolocation=(self),camera=(),microphone=()",
    );
    res.setHeader("Cache-Control", "no-store");
    if (path !== "/map.html") res.setHeader("X-Frame-Options", "DENY");
    if (production)
      res.setHeader("Strict-Transport-Security", "max-age=31536000");
    if (production)
      res.on("finish", () =>
        console.log(
          JSON.stringify({
            event: path.startsWith("/api/") ? "api" : "web",
            status: res.statusCode,
            ms: Date.now() - start,
          }),
        ),
      );

    if (req.headers.host !== host) {
      res.writeHead(403).end();
      return;
    }
    if (
      req.method === "GET" &&
      (path === "/healthz" || path === "/capabilities")
    ) {
      const ok = path !== "/healthz" || (await checkHealth());
      res
        .writeHead(ok ? 200 : 503, { "Content-Type": "application/json" })
        .end(JSON.stringify(path === "/healthz" ? { ok } : config));
      return;
    }
    if (path.startsWith("/api/")) return api(req, res);
    if (!types.has(path) || req.method !== "GET") {
      res.writeHead(404).end();
      return;
    }
    let gate = false;
    if (production) {
      if (["/shell.js", "/map.html", "/map.js"].includes(path)) {
        res.writeHead(404).end();
        return;
      }
      if (!["/gate.js", "/style.css"].includes(path)) {
        try {
          gate = !(await pageAccess(req));
        } catch {
          res.writeHead(503).end();
          return;
        }
        if (gate && path !== "/") {
          res.writeHead(401).end();
          return;
        }
      }
    }
    try {
      const body = await readFile(
        gate ? "gate.html" : path === "/" ? "index.html" : path.slice(1),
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
        .end(
          (production && !gate && path === "/"
            ? body.replace("<html ", '<html data-restricted="true" ')
            : body
          ).replace(/^\uFEFF/, ""),
        );
    } catch {
      res.writeHead(404).end();
    }
  })
  .listen(
    port,
    production && process.env.CONTAINER_NETWORK === "internal"
      ? "0.0.0.0"
      : "127.0.0.1",
    () => console.log("http://127.0.0.1:" + port),
  );
