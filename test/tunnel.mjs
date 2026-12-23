// The server behind a Cloudflare tunnel, with a stand-in for Cloudflare's relay. Needs a build. Run with: node test/tunnel.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import WebSocket from "ws";

const PORT = 3197, U = `http://localhost:${PORT}`, wait = (ms) => new Promise((r) => setTimeout(r, ms));
let asked, status = 201;
const cloud = http.createServer((q, s) => { let b = ""; q.on("data", (d) => { b += d; }); q.on("end", () => {
  asked = { url: q.url, auth: q.headers.authorization, body: JSON.parse(b) };
  s.writeHead(status, { "Content-Type": "application/json" });
  s.end(JSON.stringify({ iceServers: [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:53"] }, { urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turn:turn.cloudflare.com:53?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"], username: "u", credential: "c" }] }));
}); });
await new Promise((r) => cloud.listen(5597, r));

async function run(check) {
  const dir = mkdtempSync(join(tmpdir(), "linya-"));
  const server = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "server/index.mjs"], { env: { ...process.env, PORT, DATA_DIR: dir, GEMINI_API_KEY: "", DOMAIN: "", TURN_SECRET: "", TURN_BASE: "http://localhost:5597", CLOUDFLARE_TURN_KEY_ID: "key", CLOUDFLARE_TURN_TOKEN: "token", IP_HEADER: "cf-connecting-ip", NODE_ENV: "production" } });
  let log = ""; for (const o of [server.stdout, server.stderr]) o.on("data", (d) => { log += d; });
  try { for (let i = 0; i < 150 && !/relay:/.test(log); i++) await wait(100); assert.match(log, /relay:/, log); await check(dir, log); }
  finally { const gone = new Promise((r) => server.once("exit", r)); server.kill(); await gone; }
}
/** A visitor who starts a call from this address, and what the server tells them. */
async function visit(ip, forged) {
  const headers = { "cf-connecting-ip": ip, "x-real-ip": forged, accept: "text/html" };
  const cookie = (await fetch(U, { headers })).headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const { id } = await (await fetch(`${U}/api/rooms`, { method: "POST", headers: { ...headers, cookie, origin: U }, body: JSON.stringify({ name: "A" }) })).json();
  const ws = new WebSocket(`${U.replace("http", "ws")}/ws/${id}`, { headers: { cookie, origin: U } });
  const welcome = new Promise((r, no) => { ws.on("message", (d) => { const m = JSON.parse(d); if (m.t === "welcome") r(m); }); ws.on("error", no); });
  ws.on("open", () => ws.send(JSON.stringify({ t: "hello", page: "p", name: "A", lang: "en" })));
  const m = await welcome; ws.close(); return { id, ice: m.ice };
}

try {
  await run(async (dir) => {
    const a = await visit("203.0.113.1", "1.1.1.1"), b = await visit("203.0.113.2", "1.1.1.1"), c = await visit("203.0.113.1", "2.2.2.2");
    assert.deepEqual([asked.url, asked.auth, asked.body], ["/v1/turn/keys/key/credentials/generate-ice-servers", "Bearer token", { ttl: 86400 }]);
    assert.ok(a.ice.some((s) => s.credential === "c"), "the browser gets the relay"); assert.ok(!JSON.stringify(a.ice).includes(":53"), "without port 53");
    const db = new DatabaseSync(join(dir, "linya.db"), { readOnly: true }), net = (v) => db.prepare("SELECT net FROM rooms WHERE id = ?").get(v.id).net;
    const [x, y, z] = [a, b, c].map(net); db.close();
    assert.notEqual(x, y, "two addresses, two limits"); assert.equal(x, z, "a forged x-real-ip changes nothing");
  });
  status = 401;
  await run(async (_, log) => {
    assert.match(log, /answered 401/);
    assert.deepEqual((await visit("203.0.113.1", "")).ice, [{ urls: "stun:stun.cloudflare.com:3478" }], "a wrong key leaves calls working without a relay");
  });
  console.log("tunnel: all good");
} finally { cloud.close(); }
