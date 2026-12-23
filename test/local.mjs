// Our own interpreter in front of Google: who gets asked, and what happens when it is off. Run with: node test/local.mjs
import assert from "node:assert/strict";
import http from "node:http";
import { asked, behave, google } from "./google.mjs";
behave.delay = 10;
let status = 200; const got = [];
const box = http.createServer(async (q, s) => {
  let b = ""; for await (const p of q) b += p;
  const m = JSON.parse(b || "{}"), bad = q.headers.authorization !== "Bearer secret" ? 403 : q.url === "/health" ? 200 : status;
  if (q.url !== "/health") got.push({ url: q.url, ...m });
  s.writeHead(bad, { "Content-Type": "application/json" });
  if (bad !== 200) return s.end(JSON.stringify({ error: "no" }));
  s.end(q.url === "/say" ? "mp3" : JSON.stringify(q.url === "/health" ? { translates: ["en", "pl", "ar", "zh"], not_written: ["zh-Hant"], speaks: ["pl", "ar"], loaded: [] } : { heard: m.text ?? "heard", out: Object.fromEntries((m.to ?? []).map((c) => [c, `own ${c}`])), done: true, ms: { hear: 1, translate: 1 } }));
});
await Promise.all([new Promise((r) => google.listen(5599, r)), new Promise((r) => box.listen(5600, r))]);
Object.assign(process.env, { GEMINI_BASE: "http://localhost:5599", GEMINI_API_KEY: "k", LOCAL_VOICE_URL: "http://localhost:5600/", LOCAL_VOICE_TOKEN: "secret" });
const { interpret, speak } = await import("../server/local.mjs");
const say = (from, ...to) => interpret({ from: { name: "A", lang: from, language: from }, to: to.map((code) => ({ code, language: code, names: ["B"] })), words: ["Hadi (a friend)"], history: [], text: "hello", signal: AbortSignal.timeout(8000) });
try {
  let r = await say("pl", "en", "ar"); assert.deepEqual(r.out, { en: "own en", ar: "own ar" }); assert.deepEqual(got.at(-1).words, ["Hadi"]); assert.equal(asked.length, 0, "Google hears nothing");
  await say("pl", "ar-EG"); assert.equal(asked.length, 1, "some dialects stay with Google"); await say("pl", "sw"); assert.equal(asked.length, 2, "so do languages it doesn't have"); await say("en", "zh-Hant"); assert.equal(asked.length, 3);
  behave.status = Object.fromEntries(["gemini-helium", "gemini-3.8-flash", "gemini-3.6-flash"].map((k) => [k, [429, "quota"]])); r = await say("ar-EG", "pl"); assert.equal(r.out.pl, "own pl", "when Google refuses, a dialect is better than nothing"); behave.status = {};
  const pcm = new Int16Array([1, 2, 3]).subarray(1); await interpret({ from: { name: "A", lang: "pl", language: "Polish" }, to: [], history: [], pcm }); assert.equal(Buffer.from(got.at(-1).pcm, "base64").length, 4, "only this piece of sound");
  assert.equal(Buffer.from(await speak("ar-LB", "x"), "base64").toString(), "mp3"); assert.equal(await speak("en", "x"), null);
  status = 503; r = await say("pl", "en"); assert.match(r.out.en, /meaning/); status = 200; const n = got.length; await say("pl", "en"); assert.equal(got.length, n, "left alone for a moment");
  await new Promise((f) => setTimeout(f, 1600)); r = await say("pl", "en"); assert.equal(r.out.en, "own en", "and then it is back");
  box.closeAllConnections(); await new Promise((f) => box.close(f)); r = await say("pl", "en"); assert.match(r.out.en, /meaning/, "a computer that is off changes nothing for the people in the call");
  console.log("local voice: all good");
} catch (e) { console.error(e); process.exitCode = 1; } finally { process.exit(); }
