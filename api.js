import { execFile } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import { validate } from "./model.js";
const production = process.env.NODE_ENV === "production";
const test = process.env.NODE_ENV === "test";
const origin = production
  ? process.env.PUBLIC_ORIGIN
  : "http://127.0.0.1:" + (process.env.PORT || 4173);
if (
  production &&
  (!origin ||
    !origin.startsWith("https://") ||
    new URL(origin).origin !== origin)
)
  throw Error("PUBLIC_ORIGIN must be an HTTPS origin");
export const host = new URL(origin).host;
const cookie = production ? "__Host-journey" : "journey_dev";
const hash = (value) => createHash("sha256").update(value).digest("hex");
let running = 0;
const actions = new Set(
  "state register login logout create save read delete members invite revoke accept decline role remove".split(
    " ",
  ),
);
function query(request) {
  return new Promise((resolve, reject) => {
    const worker = execFile(
      process.env.PYTHON || "python",
      ["-I", "-X", "utf8", "store.py", test ? "test" : "local"],
      { windowsHide: true, timeout: 20000, maxBuffer: 32 * 1024 * 1024 },
      (error, out) => {
        if (error) return reject(Error("storage"));
        try {
          resolve(JSON.parse(out));
        } catch {
          reject(Error("storage"));
        }
      },
    );
    worker.stdin.on("error", () => reject(Error("storage")));
    worker.stdin.end(JSON.stringify(request));
  });
}
export async function api(req, res) {
  res.setHeader("Content-Type", "application/json;charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const end = (code, result = {}) =>
    res.writeHead(code).end(JSON.stringify(result));
  if (
    req.method !== "POST" ||
    req.headers.origin !== origin ||
    req.headers["x-journey"] !== "1" ||
    req.headers["content-type"] !== "application/json"
  )
    return end(403);
  const action = req.url.slice(5);
  if (!actions.has(action)) return end(404);
  if (
    production &&
    action === "register" &&
    process.env.ALLOW_UNVERIFIED_REGISTRATION !== "yes"
  )
    return end(403);
  if (running >= 4) return end(429);
  running++;
  try {
    let size = 0,
      buf = [];
    for await (const part of req) {
      size += part.length;
      if (size > 2 * 1024 * 1024) return end(413);
      buf.push(part);
    }
    let data;
    try {
      data = JSON.parse(Buffer.concat(buf).toString());
      if (!data || Array.isArray(data) || typeof data !== "object")
        return end(400);
      if (["register", "login"].includes(action)) {
        if (
          typeof data.email !== "string" ||
          data.email.length > 254 ||
          typeof data.password !== "string" ||
          data.password.length < 12 ||
          data.password.length > 256
        )
          return end(400);
        data.email = data.email.trim().toLowerCase();
        if (!/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(data.email))
          return end(400);
      }
      for (const k of ["person", "trip", "account", "role", "invite"]) {
        if (k in data && typeof data[k] !== "string") return end(400);
      }
      if (["create", "save"].includes(action)) {
        data.plan = validate(data.plan);
        data.plan.change = "账户保存 · " + new Date().toISOString();
      }
    } catch {
      return end(400);
    }
    const token =
      (req.headers.cookie || "")
        .split(/;\s*/)
        .find((v) => v.startsWith(cookie + "="))
        ?.slice(cookie.length + 1) || "";
    const fresh = randomBytes(32).toString("hex");
    const [code, body] = await query({
      action,
      data,
      ip: req.socket.remoteAddress,
      session: hash(token),
      fresh: hash(fresh),
    });
    if ((action === "login" && code === 200) || action === "logout") {
      const login = action === "login";
      res.setHeader(
        "Set-Cookie",
        cookie +
          "=" +
          (login ? fresh : "") +
          "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
          (login ? 43200 : 0) +
          (production ? "; Secure" : ""),
      );
    }
    return end(code, body);
  } catch {
    return end(503);
  } finally {
    running--;
  }
}
