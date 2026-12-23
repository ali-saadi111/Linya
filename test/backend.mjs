// Starts the real server with an empty database and uses it the way browsers do. Run with: npm test
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { asked, behave, google } from "./google.mjs";
behave.delay = 60;
await new Promise((r) => google.listen(5598, r));
const dir = mkdtempSync(join(tmpdir(), "linya-")), PORT = "3198", U = `http://localhost:${PORT}`, wait = (ms) => new Promise((r) => setTimeout(r, ms));
writeFileSync(join(dir, "linya.json"), JSON.stringify({ people: { oldvisitor: 12 }, nets: {}, months: { "2026-01": 99 }, rooms: { abcdefghijkl: { host: "x", net: "n", name: "Old", made: Date.now() } }, emails: ["early@example.com"] }));
let server;
async function start() {
  server = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "server/index.mjs"], { env: { ...process.env, PORT, DATA_DIR: dir, GEMINI_BASE: "http://localhost:5598", GEMINI_API_KEY: "test", OWNER_CODE: "boss", FREE_MINUTES: "5", MAX_PEOPLE: "4", NODE_ENV: "production" }, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; server.stdout.on("data", (d) => { log += d; }); server.stderr.on("data", (d) => { log += d; if (/TypeError|ReferenceError|SqliteError|ERR_/.test(d)) console.error(String(d)); });
  for (let i = 0; i < 100 && !log.includes("running at"); i++) await wait(100);
  assert.ok(log.includes("running at"), log); return () => log;
}
const stop = () => new Promise((r) => { server.once("exit", r); server.kill("SIGTERM"); });

/** A browser: it keeps its cookies. */
class Browser {
  jar = {};
  keep(r) { for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split(/=(.*)/s); if (/Max-Age=0/.test(c)) delete this.jar[k]; else this.jar[k] = v; } return r; }
  get cookie() { return Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join("; "); }
  async open(p = "/") { return this.keep(await fetch(U + p, { headers: { cookie: this.cookie, accept: "text/html" }, redirect: "manual" })); }
  async get(p) { const r = this.keep(await fetch(`${U}/api${p}`, { headers: { cookie: this.cookie } })); return { s: r.status, ...(await r.json()) }; }
  async post(p, b = {}, origin = U) { const r = this.keep(await fetch(`${U}/api${p}`, { method: "POST", headers: { cookie: this.cookie, origin, "Content-Type": "application/json" }, body: typeof b === "string" ? b : JSON.stringify(b) })); return { s: r.status, ...(await r.json()) }; }
  file(p) { return fetch(`${U}/api${p}`, { headers: { cookie: this.cookie } }); }
  async call(room, name, lang) {
    const ws = new WebSocket(`${U.replace("http", "ws")}/ws/${room}`, { headers: { cookie: this.cookie, origin: U } }), c = { ws, got: [], lines: new Map(), say: (text, fix) => ws.send(JSON.stringify({ t: "write", text, fix })), send: (m) => ws.send(JSON.stringify(m)), last: (t) => c.got.findLast((m) => m.t === t), bye: () => c.send({ t: "bye" }) };
    ws.on("message", (d) => { const m = JSON.parse(d); c.got.push(m); if (m.t === "line") c.lines.set(m.id, m); if (m.t === "drop") c.lines.delete(m.id); });
    ws.on("close", (code) => { c.closed = code; });
    await new Promise((r) => { ws.on("open", r); ws.on("error", r); });
    c.send({ t: "hello", page: crypto.randomUUID(), name, lang, mic: true }); await wait(120);
    return c;
  }
}
const until = async (f, ms = 12_000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(100)) { const v = await f(); if (v) return v; } throw new Error(`waited too long for ${f}`); };
const person = async (email, name, lang) => { const b = new Browser(); await b.open(); if (email) assert.equal((await b.post("/signup", { email, password: "correct horse", name, lang })).s, 200); return b; };

try {
  await start();
  assert.ok(existsSync(join(dir, "linya.json.old")), "the old file was taken over");
  const visitor = await person();
  assert.equal((await visitor.get("/rooms/abcdefghijkl")).name, "Old", "old links still work");

  /* accounts */
  const ola = await person("ola@example.com", "Ola", "pl"), ali = await person("Ali@Example.com ", "Ali", "ar-LB"), sam = await person("sam@example.com", "Sam", "en");
  let r = await ola.get("/me"); assert.equal(r.user.name, "Ola"); assert.equal(r.user.pass, undefined); assert.equal(r.left, 300);
  assert.equal((await ali.get("/me")).user.email, "ali@example.com");
  assert.equal((await visitor.post("/signup", { email: "ola@example.com", password: "something else", name: "X" })).error, "taken");
  assert.equal((await visitor.post("/signup", { email: "new@example.com", password: "short", name: "X" })).error, "short");
  assert.equal((await visitor.post("/signup", { email: "nope", password: "long enough", name: "X" })).error, "email");
  assert.equal((await visitor.post("/login", { email: "ola@example.com", password: "wrong wrong" })).s, 401); assert.equal((await visitor.post("/login", { email: "nobody@example.com", password: "wrong wrong" })).s, 401);
  assert.equal((await visitor.post("/login", { email: "ola@example.com", password: "correct horse" }, "https://evil.example")).s, 404, "other sites can't post");
  assert.equal((await visitor.post("/login", "not json")).s, 400);
  assert.equal((await visitor.post("/signup", { email: "big@example.com", password: "long enough", name: "x".repeat(30_000) })).s, 413);
  const phone = new Browser(); await phone.open(); assert.equal((await phone.post("/login", { email: " OLA@example.com", password: "correct horse" })).s, 200);
  assert.equal((await ola.post("/account/password", { old: "bad", password: "new password" })).error, "wrong");
  assert.equal((await ola.post("/account/password", { old: "correct horse", password: "new password" })).s, 200);
  assert.equal((await phone.get("/me")).user, null, "a new password signs out other devices"); assert.equal((await ola.get("/me")).user.name, "Ola");
  await phone.post("/login", { email: "ola@example.com", password: "new password" }); await phone.post("/logout"); assert.equal((await phone.get("/me")).user, null);

  /* groups */
  assert.equal((await visitor.post("/teams", { name: "x" })).s, 401); assert.equal((await ola.post("/teams", { name: "  " })).s, 400);
  const T = (await ola.post("/teams", { name: "Sea trip" })).id; let t = await ola.get(`/teams/${T}`);
  assert.ok(t.owner && t.room && t.code && t.people.length === 1);
  assert.equal((await ali.get(`/teams/${T}`)).s, 404, "outsiders see nothing"); assert.equal((await ali.post(`/teams/${T}/tasks`, { text: "x" })).s, 404); assert.equal((await ali.post(`/teams/${T}/delete`)).s, 404);
  r = await ali.get(`/invite/${t.code}`); assert.equal(r.name, "Sea trip"); assert.equal(r.host, "Ola"); assert.equal(r.id, null);
  assert.equal((await visitor.post(`/invite/${t.code}`)).s, 401); assert.equal((await ali.post(`/invite/${t.code}`)).id, T); await ali.post(`/invite/${t.code}`);
  t = await ali.get(`/teams/${T}`); assert.equal(t.people.length, 2); assert.equal(t.owner, false);
  assert.equal((await ali.post(`/teams/${T}`, { name: "Mine now" })).s, 404); assert.equal((await ali.post(`/teams/${T}/remove`, { user: t.people[0].id })).s, 404);
  await ali.post(`/teams/${T}/words`, { word: "Aqarat", note: "our company" }); await ola.post(`/teams/${T}/words`, { word: "Beirut" });
  const K = (await ali.post(`/teams/${T}/tasks`, { text: "Buy tickets", who: "Ola", due: "2027-02-01", lang: "en" })).id;
  assert.equal((await ali.post(`/teams/${T}/tasks`, { text: "x", due: "tomorrow" })).error, "date"); assert.equal((await sam.post(`/tasks/${K}`, { done: true })).s, 404);
  await ola.post(`/tasks/${K}`, { done: true }); t = await ola.get(`/teams/${T}`); assert.equal(t.tasks[0].done, true); assert.equal(t.tasks[0].text.en, "Buy tickets"); assert.equal(t.words.length, 2);

  /* a group call in three languages, with a guest */
  const guest = await person(); assert.equal((await guest.get(`/rooms/${t.room}`)).mine, false); assert.equal((await ola.get(`/rooms/${t.room}`)).mine, true);
  const a = await ola.call(t.room, "Ola", "pl"); assert.equal(a.last("welcome").runs, true); assert.equal(a.last("welcome").save, true); assert.equal(a.last("save"), undefined, "nothing is saved while alone");
  const b = await ali.call(t.room, "Ali", "ar-LB"), g = await guest.call(t.room, "Eve", "en"), h = await visitor.call(t.room, "Tom", "en");
  assert.equal(g.last("welcome").runs, false); assert.equal(g.last("welcome").left, null); assert.equal(g.last("welcome").people.length, 2); assert.equal(a.got.filter((m) => m.t === "peer").length, 3);
  const full = await sam.call(t.room, "Sam", "en"); await wait(100); assert.equal(full.closed, 4003, "a full call says so");
  a.say("Jutro jedziemy"); await until(() => [...g.lines.values()].some((l) => l.final && l.out));
  const L = [...a.lines.values()][0], seen = (c) => c.lines.get(L.id);
  assert.match(seen(b).out, /Lebanese/); assert.match(seen(g).out, /English/); assert.equal(seen(h).out, seen(g).out); assert.equal(seen(a).out, ""); assert.equal(seen(g).heard, "Jutro jedziemy"); assert.equal(seen(g).name, "Ola");
  let q = asked.filter((x) => !x.json).at(-1); assert.match(q.rules, /Aqarat \(our company\); Beirut/); assert.match(q.rules, /Eve and Tom read English/); assert.equal((q.rules.match(/^MEANS \d/gm)).length, 2, "each language once");
  g.say("Not hers", L.id); await wait(200); assert.equal(seen(a).heard, "Jutro jedziemy", "only your own lines can be corrected");
  a.say("Pojutrze jedziemy", L.id); await until(() => seen(a).heard === "Pojutrze jedziemy" && seen(b).final && seen(b).out);
  g.send({ t: "save", on: false }); await wait(100); assert.equal(g.got.filter((m) => m.t === "save" && !m.on).length, 0, "guests can't switch notes off");
  g.send({ t: "rtc", to: 1, d: { hi: 1 } }); await until(() => a.last("rtc")?.d.hi === 1 && a.last("rtc").p === 3);
  a.send({ t: "save", on: false }); await until(() => g.last("save")?.on === false); b.say("off the record"); await until(() => [...a.lines.values()].some((l) => l.name === "Ali" && l.final));
  a.send({ t: "save", on: true }); await until(() => g.last("save")?.on === true); b.say("on the record"); await until(() => [...a.lines.values()].filter((l) => l.name === "Ali" && l.final).length === 2);
  const M = a.last("save").meeting; assert.ok(M); assert.equal((await ola.get(`/teams/${T}`)).here.length, 4); await ali.post(`/teams/${T}/words`, { word: "Hadi" }); b.say("new word"); await wait(400); assert.match(asked.filter((x) => !x.json).at(-1).rules, /Hadi/);
  assert.equal((await ola.get(`/meetings/${M}`)).state, "live"); assert.equal((await ola.post(`/meetings/${M}/delete`)).s, 403);
  // a dropped connection comes back to the same place
  g.ws.terminate(); await wait(200); assert.equal(a.last("away").p, 3); const g2 = await guest.call(t.room, "Eve", "en"); assert.equal(g2.last("welcome").you, 3); assert.ok(g2.last("welcome").lines.length >= 3); assert.equal(a.last("peer").fresh, true);
  await wait(1100); r = await ola.get("/me"); assert.ok(r.left < 300, "the group's owner pays"); assert.equal((await ali.get("/me")).left, 300);
  for (const c of [a, b, g2, h]) c.bye();
  let m = await until(async () => { const x = await ola.get(`/meetings/${M}`); return x.state === "ready" && x; }, 20_000);

  /* the notes */
  assert.equal(m.title, "Trip to the sea"); assert.deepEqual(Object.keys(m.notes).sort(), ["ar-LB", "en", "pl"]); assert.equal(m.notes.en.title, "~Trip to the sea"); assert.equal(m.notes.pl.tasks[1].due, "", "only real dates");
  assert.equal(m.tasks.length, 2); assert.deepEqual(m.tasks[0].text, { pl: "Book the bus", "ar-LB": "~Book the bus", en: "~Book the bus" }); assert.equal(m.people.length, 4);
  const heard = m.lines.map((l) => l.heard).join("|"); assert.match(heard, /Pojutrze/); assert.match(heard, /on the record/); assert.doesNotMatch(heard, /off the record|Jutro/);
  assert.equal((await ola.get(`/teams/${T}`)).tasks.filter((x) => !x.done).length, 2); assert.equal((await ola.get(`/teams/${T}/search?q=pojutrze`)).found.length, 1); assert.equal((await ola.get(`/teams/${T}/search?q=POJUTRZÉ`)).found.length, 1); assert.equal((await ola.get(`/teams/${T}/search?q=${encodeURIComponent('":"')}`)).found.length, 0); assert.equal((await ola.get(`/teams/${T}/search?q=${encodeURIComponent("%%")}`)).found.length, 0); assert.equal((await sam.get(`/teams/${T}/search?q=pojutrze`)).s, 404);
  // who may see it
  assert.equal((await guest.get(`/meetings/${M}`)).edit, false, "people who were there can read"); assert.equal((await guest.get(`/meetings/${M}`)).share, null); assert.equal((await sam.get(`/meetings/${M}`)).s, 404); assert.equal((await guest.post(`/meetings/${M}`, { title: "x" })).s, 404); assert.equal((await guest.post(`/tasks/${m.tasks[0].id}`, { done: true })).s, 404);
  const code = (await ali.post(`/meetings/${M}/share`, { on: true })).share; assert.equal((await sam.get(`/meetings/${M}?s=${code}`)).edit, false); await ali.post(`/meetings/${M}/share`, { on: false }); assert.equal((await sam.get(`/meetings/${M}?s=${code}`)).s, 404);
  assert.equal((await ali.post(`/meetings/${M}/delete`)).s, 403, "members can't delete a group's meeting"); await ali.post(`/meetings/${M}`, { title: "Our trip" }); await ali.post(`/meetings/${M}/language`, { lang: "fr" }); assert.equal((await ola.get(`/meetings/${M}`)).notes.fr.title, "~Trip to the sea");
  // files
  let f = await ola.file(`/meetings/${M}/file?what=transcript&lang=en`), body = await f.text(); assert.match(f.headers.get("content-disposition"), /Our trip - transcript\.txt/); assert.match(body, /\] Ola: .*\n    Pojutrze jedziemy/); assert.match(body, /Transcript|~Trip/);
  f = await ola.file(`/meetings/${M}/file?what=notes&lang=ar-LB&as=docx`); body = Buffer.from(await f.arrayBuffer()); assert.equal(body.subarray(0, 2).toString(), "PK"); assert.ok(body.length > 5000); writeFileSync(join(tmpdir(), "linya-notes-ar.docx"), body);
  f = await ola.file(`/meetings/${M}/file?what=notes&lang=en`); body = await f.text(); assert.match(body, /\[ \] Ali: ~Book the bus \(by January 8, 2027\)/); writeFileSync(join(tmpdir(), "linya-notes-en.txt"), body); assert.equal((await sam.file(`/meetings/${M}/file`)).status, 404);

  /* two people without accounts */
  const x = await person(), y = await person(), R = (await x.post("/rooms", { name: "Xi", save: true })).id; const cx = await x.call(R, "Xi", "en"), cy = await y.call(R, "Yo", "en");
  cx.say("Same language, still saved"); await until(() => cy.lines.size); const N = cx.last("save").meeting; cx.bye(); cy.bye(); await until(async () => (await y.get(`/meetings/${N}`)).state === "ready", 20_000);
  assert.equal((await y.get(`/meetings/${N}`)).edit, false); assert.equal((await x.get(`/meetings/${N}`)).edit, true); assert.equal((await x.get("/space")).meetings.length, 1);
  await x.post("/signup", { email: "xi@example.com", password: "long enough", name: "Xi", lang: "en" }); const x2 = new Browser(); await x2.open(); await x2.post("/login", { email: "xi@example.com", password: "long enough" }); assert.equal((await x2.get("/space")).meetings.length, 1, "earlier meetings move into the account"); assert.equal((await x2.get(`/meetings/${N}`)).edit, true);
  const quiet = (await x.post("/rooms", { name: "Xi" })).id, c1 = await x.call(quiet, "Xi", "en"), c2 = await y.call(quiet, "Yo", "pl"); c1.say("secret"); await until(() => [...c2.lines.values()].some((l) => l.out)); c1.bye(); c2.bye(); await wait(300); assert.equal((await x.get("/space")).meetings.length, 1, "nothing is saved unless it was asked for");

  /* notes that fail, and a restart in the middle of a call */
  behave.status = Object.fromEntries(["gemini-3.8-flash", "gemini-helium", "gemini-3.6-flash"].map((k) => [k, [500, "down"]]));
  const R2 = (await x.post("/rooms", { name: "Xi", save: true })).id, d1 = await x.call(R2, "Xi", "en"), d2 = await y.call(R2, "Yo", "en"); d1.say("hello again"); await until(() => d2.lines.size); const F = d1.last("save").meeting; d1.bye(); d2.bye();
  await until(async () => (await x.get(`/meetings/${F}`)).state === "failed", 20_000); behave.status = {}; assert.equal((await x.post(`/meetings/${F}/retry`)).s, 200); await until(async () => (await x.get(`/meetings/${F}`)).state === "ready");
  const R3 = (await x.post("/rooms", { name: "Xi", save: true })).id, e1 = await x.call(R3, "Xi", "en"), e2 = await y.call(R3, "Yo", "en"); e1.say("cut off"); await until(() => e2.lines.size); const G = e1.last("save").meeting;
  await stop(); await start(); m = await until(async () => { const v = await x.get(`/meetings/${G}`); return v.state === "ready" && v; }, 20_000); assert.equal(m.lines[0].heard, "cut off", "a restart loses nothing");
  assert.equal((await ola.get("/me")).user.name, "Ola", "and nobody has to sign in again");

  /* the owner of the site */
  assert.equal((await ola.get("/admin")).s, 404); const boss = new Browser(); await boss.open("/?owner=wrong"); assert.equal((await boss.get("/admin")).s, 404); await boss.open("/?owner=boss"); r = await boss.get("/admin"); assert.ok(r.users.length >= 4); assert.equal(r.emails[0].email, "early@example.com"); assert.ok(r.month.seconds > 0);
  const S = r.users.find((u) => u.email === "sam@example.com").id; await boss.post("/admin/user", { id: S, unlimited: true }); assert.equal((await sam.get("/me")).left, null);
  const token = (await boss.post("/admin/reset", { id: S })).token, fresh = new Browser(); await fresh.open(); assert.equal((await fresh.post("/reset", { token, password: "brand new one" })).s, 200); assert.equal((await fresh.get("/me")).user.name, "Sam"); assert.equal((await fresh.post("/reset", { token, password: "brand new two" })).s, 404, "a reset link works once");

  /* leaving */
  await ola.post(`/teams/${T}/remove`, { user: (await ola.get(`/teams/${T}`)).people[1].id }); assert.equal((await ali.get(`/teams/${T}`)).s, 404); assert.equal((await ali.post(`/invite/${t.code}`)).s, 404, "the old invitation stops working");
  assert.equal((await ola.post(`/teams/${T}/leave`)).error, "owner"); assert.equal((await ola.post("/account/delete", { password: "nope" })).error, "wrong"); assert.equal((await ola.post("/account/delete", { password: "new password" })).s, 200); assert.equal((await ola.get("/me")).user, null); assert.equal((await ali.get(`/meetings/${M}`)).s, 404, "a deleted group takes its meetings with it");
  let blocked; for (let i = 0; i < 12; i++) blocked = await visitor.post("/login", { email: "ali@example.com", password: "guess guess" }); assert.equal(blocked.s, 429, "guessing passwords is stopped");
  assert.equal(readdirSync(join(dir, "copies")).length, 1, "a daily copy is kept");
  console.log("accounts, groups, calls, notes and files: all passed");
} catch (e) { console.error(e); process.exitCode = 1; } finally { await stop(); process.exit(); }
