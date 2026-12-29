import { execFile } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import { validate } from "./model.js";
export const production = process.env.NODE_ENV === "production";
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
  "state profile export others closeAccount password verify sendVerification recover reset register login logout create save read delete members invite revoke accept decline role remove".split(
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
  if (production && action === "register") return end(403);
  if (
    !test &&
    ["recover", "reset", "verify", "sendVerification"].includes(action)
  )
    return end(503);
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
      if (
        ["register", "login", "password", "closeAccount"].includes(action) &&
        (typeof data.password !== "string" ||
          data.password.length < 12 ||
          data.password.length > 256)
      )
        return end(400);
      if (
        ["password", "reset"].includes(action) &&
        (typeof data.newPassword !== "string" ||
          data.newPassword.length < 12 ||
          data.newPassword.length > 256)
      )
        return end(400);
      if (
        ["verify", "reset"].includes(action) &&
        (typeof data.code !== "string" ||
          !/^[a-zA-Z0-9_-]{43}$/.test(data.code))
      )
        return end(400);
      if (action === "profile") {
        if (
          typeof data.nickname !== "string" ||
          data.nickname.length > 40 ||
          /[\x00-\x1f]/.test(data.nickname)
        )
          return end(400);
        data.nickname = data.nickname.trim();
      }
      if (["register", "login", "recover"].includes(action)) {
        if (typeof data.email !== "string" || data.email.length > 254)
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
    if (
      (["login", "password", "closeAccount"].includes(action) &&
        code === 200) ||
      action === "logout"
    ) {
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

export async function checkHealth() {
  if (running >= 4) return false;
  running++;
  try {
    return (
      (await query({ action: "health", session: "", data: {} }))[0] === 200
    );
  } catch {
    return false;
  } finally {
    running--;
  }
}
export const config = { mail: test, registration: !production };

const pendingPages = new Map();
export async function pageAccess(req) {
  const value = (req.headers.cookie || "")
    .split(/;\s*/)
    .find((x) => x.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
  if (!value || !/^[a-f0-9]{64}$/.test(value)) return false;
  const key = hash(value);
  if (pendingPages.has(key)) return pendingPages.get(key);
  if (running >= 4) throw Error("busy");
  const check = checkPage(key);
  pendingPages.set(key, check);
  try {
    return await check;
  } finally {
    pendingPages.delete(key);
  }
}
async function checkPage(key) {
  running++;
  try {
    const [code] = await query({
      action: "pageAccess",
      session: key,
      data: {},
    });
    if (code !== 200 && code !== 401) throw Error("storage");
    return code === 200;
  } finally {
    running--;
  }
}
