import http from "node:http";
import { readFile } from "node:fs/promises";
const port = Number(process.env.PORT || 4173);
const types = new Map(
  Object.entries({
    "/": "text/html",
    "/style.css": "text/css",
    "/app.js": "text/javascript",
    "/model.js": "text/javascript",
    "/seed": "application/json",
  }),
);
http
  .createServer(async (req, res) => {
    const path = req.url;
    if (!types.has(path) || req.headers.host !== "127.0.0.1:" + port) {
      res.writeHead(404).end();
      return;
    }
    try {
      const body = await readFile(
        path === "/"
          ? "index.html"
          : path === "/seed"
            ? "private/trip.json"
            : path.slice(1),
        "utf8",
      );
      res
        .writeHead(200, {
          "Content-Type": types.get(path) + "; charset=utf-8",
          "Cache-Control": "no-store",
          "Cross-Origin-Resource-Policy": "same-origin",
          "Content-Security-Policy":
            "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
          "Referrer-Policy": "no-referrer",
        })
        .end(body.replace(/^\uFEFF/, ""));
    } catch {
      res.writeHead(404).end();
    }
  })
  .listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
