// One program: the pages, the calls and the interpreter.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";
import next from "next";
import { WebSocketServer } from "ws";
import { loadVad } from "./vad.mjs";

const dev = process.argv.includes("--dev"), port = Number(process.env.PORT) || 3000, hostname = process.env.HOST || (dev ? "localhost" : "0.0.0.0");
process.env.PORT = String(port);
const app = next({ dev, hostname, port });
await app.prepare(); // also reads .env and .env.local, so everything that needs them is loaded after it
const { bySession } = await import("./accounts.mjs"), { route, Stop } = await import("./api.mjs"), { db, tidy } = await import("./db.mjs");
const { selfCheck } = await import("./gemini.mjs"), { selfCheck: localCheck } = await import("./local.mjs"), { finish, unfinished } = await import("./meetings.mjs"), { join } = await import("./rooms.mjs"), { prepare } = await import("./relay.mjs");
const page = app.getRequestHandler(), upgrade = app.getUpgradeHandler();

const cookies = (req) => Object.fromEntries((req.headers.cookie ?? "").split(/;\s*/).map((c) => { const i = c.indexOf("="); return [c.slice(0, i), c.slice(i + 1)]; }));
const ownerMark = () => createHmac("sha256", process.env.OWNER_CODE).update("linya-owner").digest("hex");
const equal = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const secure = (req) => (req.headers["x-forwarded-proto"] ?? "").split(",")[0] === "https" ? "; Secure" : "";
const cookie = (req, name, value) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${value ? 34560000 : 0}${secure(req)}`;
/** A visitor is a random number in a cookie, and perhaps someone who has signed in. Hashed, so nobody can write someone else's id into their own. */
function person(req) {
  const c = cookies(req);
  if (!/^[\w-]{32}$/.test(c.linya_id ?? "")) return null;
  return { id: createHash("sha256").update(c.linya_id).digest("base64url").slice(0, 24), user: bySession(c.linya_in), owner: !!process.env.OWNER_CODE && !!c.linya_owner && equal(c.linya_owner, ownerMark()) };
}
/** The internet connection, as a code instead of the address itself. IP_HEADER names the header that the proxy in front always sets itself. */
function network(req) {
  const ip = String(req.headers[(process.env.IP_HEADER || "x-real-ip").toLowerCase()] ?? req.socket.remoteAddress ?? "");
  return createHmac("sha256", process.env.GEMINI_API_KEY || process.env.LOCAL_VOICE_TOKEN || "linya").update(ip.includes(":") && !ip.startsWith("::ffff:") ? ip.split(":").slice(0, 4).join(":") : ip).digest("base64url").slice(0, 16);
}
const foreign = (req) => { try { return !!req.headers.origin && new URL(req.headers.origin).host !== req.headers.host; } catch { return true; } };
const reply = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(body)); };
async function body(req, max) {
  const parts = []; let n = 0;
  for await (const p of req) { if ((n += p.length) > max) throw new Error("too big"); parts.push(p); }
  return Buffer.concat(parts);
}

async function api(req, res, url) {
  const run = route(req.method, url.pathname);
  if (!run || (req.method === "POST" && foreign(req))) return reply(res, 404, { error: "no" });
  const me = person(req);
  if (req.method === "POST" && !me) return reply(res, 400, { error: "cookies" });
  const c = {
    me, url, net: network(req), session: cookies(req).linya_in,
    bytes: (max) => body(req, max),
    json: async () => { try { const j = JSON.parse(await body(req, 20_000)); if (j && typeof j === "object") return j; } catch (e) { if (e.message === "too big") throw e; } throw new Stop(400, "json"); },
    enter: (token) => res.setHeader("Set-Cookie", cookie(req, "linya_in", token)),
  };
  try {
    const out = await run(c);
    if (!out?.file) return reply(res, 200, out);
    res.writeHead(200, { "Content-Type": out.type, "Content-Length": out.body.length, "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="${out.file.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(out.file)}` });
    res.end(out.body);
  } catch (e) { if (!(e instanceof Stop)) throw e; reply(res, e.status, { error: e.code }); }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (req.method === "GET" && !url.pathname.startsWith("/_next/")) {
      const code = url.searchParams.get("owner");
      if (code && process.env.OWNER_CODE) {
        if (equal(code, process.env.OWNER_CODE)) res.setHeader("Set-Cookie", [cookie(req, "linya_owner", ownerMark()), ...(person(req) ? [] : [cookie(req, "linya_id", randomBytes(24).toString("base64url"))])]);
        res.writeHead(302, { Location: "/" }); return res.end();
      }
      if (!person(req) && /text\/html/.test(req.headers.accept ?? "")) res.setHeader("Set-Cookie", cookie(req, "linya_id", randomBytes(24).toString("base64url")));
    }
    await page(req, res);
  } catch (e) {
    console.error(req.url, e.message);
    if (!res.headersSent) reply(res, e.message === "too big" ? 413 : 500, { error: "server" });
  }
});

const calls = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
server.on("upgrade", (req, socket, head) => {
  const m = new URL(req.url, "http://x").pathname.match(/^\/ws\/([\w-]{12})$/);
  if (!m) return upgrade(req, socket, head);
  const me = person(req);
  if (foreign(req) || !me) { socket.write("HTTP/1.1 403 Forbidden\r\n\r\n"); return socket.destroy(); }
  calls.handleUpgrade(req, socket, head, (ws) => join(ws, m[1], me));
});
setInterval(() => { for (const ws of calls.clients) { if (ws.alive === false) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 10_000).unref();

for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { try { db.close(); } finally { process.exit(0); } });
const cut = unfinished(); // calls that were on when the server last stopped
server.listen(port, hostname, () => {
  console.log(`Linya is running at http://${hostname === "0.0.0.0" ? "localhost" : hostname}:${port}`);
  if (process.env.OWNER_CODE) console.log(`Open /?owner=${process.env.OWNER_CODE} once in your browser to use it without the time limit.`);
  void prepare();
  void localCheck();
  void loadVad().then(selfCheck).then(() => cut.forEach(finish));
  const clean = () => { try { tidy(); } catch (e) { console.error("daily copy:", e.message); } };
  clean(); setInterval(clean, 6 * 3_600_000).unref();
});
