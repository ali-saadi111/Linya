// Our own interpreter on a computer with an NVIDIA card: Faster-Whisper, QuickMT and Piper (see voice/server.py).
// Without a GEMINI_API_KEY it does everything and nothing goes to Google. With one it is asked first, and Google
// takes over for languages it doesn't have, and whenever it is off, busy or still loading.
import { interpret as google } from "./gemini.mjs";

const HOST = (process.env.LOCAL_VOICE_URL || "").replace(/\/$/, "");
// These Arabic dialects were not tested well enough yet, so they keep Google, as long as Google answers.
const SKIP = new Set((process.env.LOCAL_VOICE_SKIP ?? "ar-EG,ar-SA,ar-IQ,ar-MA").split(",").map((s) => s.trim()).filter(Boolean));
const base = (c) => c.split("-")[0];
const hasGoogle = () => !!process.env.GEMINI_API_KEY;
/** Someone can translate at all. */
export const translates = () => hasGoogle() || !!HOST;
let can = null, off = 0, asking = null; // what it can do, and until when it is left alone

async function ask(path, body, signal) {
  const res = await fetch(HOST + path, { method: "POST", signal, headers: { Authorization: `Bearer ${process.env.LOCAL_VOICE_TOKEN ?? ""}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw Object.assign(new Error((await res.json().catch(() => ({}))).error ?? `status ${res.status}`), { status: res.status });
  return res;
}
/** Leaves it alone for a moment after a problem, so a computer that is off doesn't slow down every sentence. */
function rest(e) {
  if (e.status === 400) return; // this one request was the problem
  off = Date.now() + (!hasGoogle() ? 0 : e.status === 503 ? 1500 : 15_000);
  if (e.status !== 503) { can = null; console.warn(`local voice: ${e.name === "TimeoutError" ? "no answer in time" : e.cause?.code ?? e.message}.${hasGoogle() ? " Google takes over." : ""}`); }
}
async function ready() {
  if (!HOST || Date.now() < off) return null;
  if (can) return can;
  asking ??= ask("/health", {}, AbortSignal.timeout(1500)).then((r) => r.json())
    .then((h) => { can = { reads: new Set(h.translates), silent: new Set(h.silent), speaks: new Set(h.speaks) }; console.log("local voice: ready"); return can; })
    .catch((e) => { rest(e); return null; }).finally(() => { asking = null; });
  return asking;
}
const fits = (h, from, to, spoken) => h.reads.has(base(from)) && !(spoken && h.silent.has(base(from))) && to.every((c) => h.reads.has(base(c)));

/** The same question and answer as in gemini.mjs. */
export async function interpret(q) {
  const h = await ready(), codes = q.to.map((t) => t.code);
  if (!hasGoogle()) {
    const r = h && fits(h, q.from.lang, codes, !!q.pcm) ? await own(q, codes, q.draft ? undefined : 6) : null;
    if (r) return r;
    throw new Error(h ? "our own interpreter couldn't translate this" : "our own interpreter is off");
  }
  if (!h || !fits(h, q.from.lang, codes, !!q.pcm)) return google(q);
  if (![q.from.lang, ...codes].some((c) => SKIP.has(c))) {
    const r = await own(q, codes); if (r) return r;
    try { return await google(q); }
    catch (e) { const late = q.signal?.aborted || q.draft || !can ? null : await own(q, codes, 6); if (late) return late; throw e; } // it was still loading, and Google can't help
  }
  try { return await google(q.draft ? q : { ...q, signal: AbortSignal.any([q.signal, AbortSignal.timeout(7000)].filter(Boolean)) }); }
  catch (e) { const r = q.signal?.aborted || q.draft ? null : await own(q, codes); if (r) return r; throw e; }
}
/** Null when it couldn't help. */
async function own({ from, words = [], pcm, text, draft, signal }, codes, wait) {
  const limit = AbortSignal.timeout(wait ? wait * 1000 + 2000 : draft ? 2500 : 5000);
  try {
    const body = { lang: from.lang, to: codes, draft: !!draft, wait, words: words.map((w) => w.replace(/ \(.*\)$/, "")), ...(pcm ? { pcm: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString("base64") } : { text }) };
    const r = await (await ask("/interpret", body, signal ? AbortSignal.any([signal, limit]) : limit)).json();
    if (process.env.LOG_DELAY) console.log(`local voice: ${r.ms.hear} ms to hear, ${r.ms.translate} ms to translate`);
    return r;
  } catch (e) {
    if (signal?.aborted) throw e;
    rest(e);
    return null;
  }
}

/** Someone waits for a call: the models are loaded before the first sentence. */
export async function warm(langs, aloud) {
  if (!(await ready())) return;
  await ask("/warm", { langs: [...new Set(["en", ...langs])], say: aloud, voices: langs }, AbortSignal.timeout(3000)).catch(rest);
}

/** One line as sound (MP3, base64), or null. Then the listener's browser reads it with its own voice. */
export async function speak(lang, text) {
  const h = await ready();
  if (!h || !(h.speaks.has(lang) || h.speaks.has(base(lang)))) return null;
  try { return Buffer.from(await (await ask("/say", { lang, text }, AbortSignal.timeout(6000))).arrayBuffer()).toString("base64"); }
  catch (e) { rest(e); return null; }
}
export async function selfCheck() { if (HOST) await ready(); }
