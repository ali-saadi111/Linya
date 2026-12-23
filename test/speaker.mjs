// Plays recorded speech at normal speed into the part that cuts and translates it. Run with: npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { asked, behave, google } from "./google.mjs";
await new Promise((r) => google.listen(5599, r));
process.env.GEMINI_BASE = "http://localhost:5599"; process.env.GEMINI_API_KEY = "test";
const { Speaker } = await import("../server/speaker.mjs"), { loadVad } = await import("../server/vad.mjs"), { interpret } = await import("../server/gemini.mjs");
await loadVad();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function play(name) {
  asked.length = 0;
  let n = 1; const lines = new Map(), events = [], t0 = Date.now();
  const s = new Speaker({ id: () => n++, who: () => ({ from: { name: "Ola", language: "Polish" }, to: [{ code: "ar-LB", names: ["Ali"], language: "Lebanese Arabic" }] }), history: () => [], line: (id, f) => { lines.set(id, { ...lines.get(id), ...f }); events.push({ id, at: Date.now() - t0, ...f }); }, drop: (id) => lines.delete(id), talking: () => {}, trouble: (e) => events.push({ trouble: e.message }) });
  const b = readFileSync(new URL(`${name}.wav`, import.meta.url)).subarray(44), pcm = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  for (let i = 0; i + 1600 <= pcm.length; i += 1600) { s.push(pcm.slice(i, i + 1600)); await wait(Math.max(0, (i + 1600) / 16 - (Date.now() - t0))); }
  await wait(1200); s.close();
  const careful = asked.filter((q) => q.model === "gemini-helium" && !q.stopped), drafts = asked.filter((q) => q.model !== "gemini-helium");
  console.log(`${name.padEnd(11)} lines ${lines.size} | careful ${careful.map((q) => q.sound + " s")} | drafts ${drafts.map((q) => q.sound + " s")} | first text at ${events.find((e) => e.out)?.at ?? "-"} ms | after pause ${events.filter((e) => e.final).map((e) => e.ms + " ms")}`);
  return { lines: [...lines.values()], careful, drafts, events };
}
let r = await play("two"); assert.equal(r.lines.length, 2); assert.ok(r.lines.every((l) => l.final && l.out));
r = await play("hesitate"); assert.equal(r.lines.length, 1, "a short hesitation doesn't break the sentence"); assert.equal(r.careful.length, 1);
behave.answer = (q) => (q.sound < 3 ? { heard: "Myślę, że w przyszłym tygodniu", means: "I think next week", done: "no" } : { heard: "Myślę, że w przyszłym tygodniu pojedziemy razem nad morze.", means: "I think we'll go to the sea together next week.", done: "yes" });
r = await play("unfinished"); assert.equal(r.lines.length, 1, "an unfinished sentence is joined with the rest"); assert.equal(r.lines[0].out["ar-LB"], "I think we'll go to the sea together next week."); assert.ok(r.lines[0].final);
behave.answer = null;
r = await play("long"); assert.ok(r.drafts.length >= 2, "text shows up while they are still talking"); assert.ok(r.careful.every((q) => q.sound <= 16.5));
r = await play("noise"); assert.equal(r.lines.length, 0); assert.equal(asked.length, 0, "noise is never sent");
r = await play("cough"); assert.equal(r.lines.length, 0);
behave.answer = () => ({ heard: "", means: "", done: "yes" });
r = await play("two"); assert.equal(r.lines.length, 0, "nothing understood means no line");
behave.answer = null;

// Models that this key can't use, thinking levels, busy servers
const who = { from: { name: "Ola", language: "Polish" }, to: [{ code: "en", names: ["Ali"], language: "English" }], history: [{ name: "Ali", heard: "Hi", out: "Cześć" }], text: "Dzień dobry" };
behave.status = { "gemini-helium": [503, "overloaded"] }; asked.length = 0;
assert.ok((await interpret(who)).out); assert.deepEqual(asked.map((q) => q.model), ["gemini-helium", "gemini-3.8-flash", "gemini-3.8-flash"], "busy: use the next model"); assert.equal(asked.at(-1).thinking, "low");
behave.status = { "gemini-helium": [404, "models/gemini-helium is not found"] }; await interpret(who); asked.length = 0; await interpret(who); assert.deepEqual(asked.map((q) => q.model), ["gemini-3.8-flash"], "a missing model is remembered");
assert.match(asked[0].text, /Earlier in this call:\nAli: Hi \[Cześć\]/); assert.match(asked[0].rules, /between Ola and Ali\. Ola is speaking Polish\. Ali reads English\./);
// Three languages at once, a group's own words, and only writing down
let g = await interpret({ ...who, to: [{ code: "en", names: ["Ali", "Sam"], language: "English" }, { code: "fr", names: ["Léa"], language: "French" }], words: ["Aqarat", "Hadi (our lawyer)"] });
assert.deepEqual(Object.keys(g.out), ["en", "fr"]); assert.match(g.out.fr, /\[French\]$/); assert.match(asked.at(-1).rules, /Ali and Sam read English\. Léa reads French\./); assert.match(asked.at(-1).rules, /Aqarat; Hadi \(our lawyer\)/); assert.match(asked.at(-1).rules, /exactly four lines/);
g = await interpret({ ...who, to: [] }); assert.deepEqual(g.out, {}); assert.ok(g.heard); assert.match(asked.at(-1).rules, /transcriber/); assert.doesNotMatch(asked.at(-1).rules, /MEANS|translat/);
behave.status = Object.fromEntries(["gemini-3.8-flash", "gemini-3.6-flash"].map((m) => [m, [400, "API key not valid. Please pass a valid API key."]]));
await assert.rejects(interpret(who), (e) => e.key === true);
console.log("speech and translation: all passed"); process.exit(0);
