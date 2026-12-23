// A call: the people in it, the messages that connect their voices, and an interpreter for each of them.
import { interpret, speak, warm } from "./local.mjs";
import { describe, same, valid } from "./languages.mjs";
import * as meetings from "./meetings.mjs";
import { ice } from "./relay.mjs";
import { Speaker } from "./speaker.mjs";
import { left, rooms as saved, spend } from "./store.mjs";
import { isIn, vocabulary } from "./teams.mjs";
import { db } from "./db.mjs";

const live = new Map(); // id → Room
const HOLD = 45_000;    // a dropped connection keeps its seat this long
const GOODBYE = 6000;   // time for the last words of someone who leaves
const HISTORY = 10;
export const MOST = Math.min(8, Math.max(2, Number(process.env.MAX_PEOPLE) || 8)); // everyone sends their voice to everyone, so more would be too much for a phone

class Seat {
  constructor(p, me) { this.p = p; this.person = me.id; }
  ws = null; page = ""; info = null; speaker = null; gone = null; away = 0;
  get here() { return !!(this.ws && this.info); }
  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
}

class Room {
  seats = new Map();   // number → Seat
  numbers = new Map(); // person → number, so someone who comes back still owns their lines
  lines = [];
  n = 1;
  stopped = null;      // why there are no subtitles: out, cap, network
  meeting = null;      // the saved meeting, once there is one
  constructor(id, meta) { this.id = id; this.meta = meta; this.save = !!meta.save; this.words = vocabulary(meta.team); }

  get here() { return [...this.seats.values()].filter((s) => s.here); }
  others(seat) { return this.here.filter((s) => s !== seat); }
  tell(m, but) { for (const s of this.seats.values()) if (s !== but) s.send(m); }
  /** The languages the others read, without this person's own. */
  targets(seat) {
    const out = [];
    for (const { info } of this.others(seat)) {
      if (same(info.lang, seat.info.lang)) continue;
      const t = out.find((x) => same(x.code, info.lang));
      if (t) t.names.push(info.name); else out.push({ code: info.lang, language: describe(info.lang), names: [info.name] });
    }
    return out;
  }
  /** Someone is listening to the microphones: to translate, or to write down what is being saved. */
  working() { const h = this.here; return !!process.env.GEMINI_API_KEY && h.length > 1 && !this.stopped && (this.save || h.some((s) => !same(s.info.lang, h[0].info.lang))); }
  unlimited() { return !!(this.free || (this.meta.user && db.get("SELECT unlimited FROM users WHERE id = ?", this.meta.user)?.unlimited)); }
  runs(seat) { return seat.person === this.meta.host || !!(seat.user && (seat.user === this.meta.user || isIn(this.meta.team, seat.user))); }

  sit(ws, me) {
    let seat = [...this.seats.values()].find((s) => s.person === me.id);
    if (!seat) {
      if (this.seats.size >= MOST) { const idle = [...this.seats.values()].find((s) => !s.ws); if (!idle) return null; this.leave(idle); }
      const p = this.numbers.get(me.id) ?? this.numbers.size + 1;
      this.numbers.set(me.id, p);
      seat = new Seat(p, me); this.seats.set(p, seat);
    }
    if (seat.ws) { seat.ws.seat = null; seat.ws.close(4009, "open elsewhere"); }
    clearTimeout(seat.gone);
    seat.ws = ws; ws.seat = seat; seat.user = me.user?.id ?? null; seat.info = null;
    if (me.owner && this.runs(seat)) this.free = true;
    return seat;
  }
  hello(seat, m) {
    const fresh = seat.page !== String(m.page ?? "").slice(0, 40);
    seat.page = String(m.page ?? "").slice(0, 40);
    this.know(seat, m);
    if (this.stopped === "out" && (this.unlimited() || left(this.meta.host) > 0)) this.stopped = null;
    seat.speaker ??= this.speaker(seat);
    seat.send({ t: "welcome", you: seat.p, runs: this.runs(seat), ice: ice(), lines: this.lines.map((l) => this.view(l, seat)), people: this.others(seat).map((s) => this.card(s)), save: this.save, meeting: this.meeting, left: this.unlimited() || !this.runs(seat) ? null : left(this.meta.host), stopped: this.stopped, ready: !!process.env.GEMINI_API_KEY });
    this.tell({ t: "peer", fresh, ...this.card(seat) }, seat);
    this.record();
    this.listen();
  }
  card(s) { return { p: s.p, page: s.page, ...s.info }; }
  know(seat, m) {
    seat.info = { name: String(m.name ?? "").replace(/\s+/g, " ").trim().slice(0, 40) || (seat.person === this.meta.host ? this.meta.name : "") || "Guest", lang: valid(m.lang) ? m.lang : "en", mic: m.mic !== false };
    seat.aloud = m.aloud === true;
    if (this.meeting && this.save) meetings.attend(this.meeting, seat.p, seat.person, seat.user, seat.info.name, seat.info.lang);
  }
  /** Tells everyone whether to send their sound. */
  listen() { const on = this.working(); this.tell({ t: "listen", on }); if (this.here.length) void warm([...new Set(this.here.map((s) => s.info.lang))], this.here.some((s) => s.aloud)); }

  /** Reads a finished line to everyone who asked for it. One recording for each language, in the order things were said. */
  read(l) {
    const by = new Map();
    for (const s of this.here) { const out = s.aloud && this.view(l, s).out; if (out) by.set(s.info.lang, { out, seats: [...(by.get(s.info.lang)?.seats ?? []), s] }); }
    l.said ??= {};
    for (const [lang, { out, seats }] of by) {
      const before = l.said[lang] ?? "", text = (before && out.startsWith(before) ? out.slice(before.length) : out).trim(); // a sentence that went on: only the new part
      l.said[lang] = out;
      if (!text || out === before) continue;
      const since = Date.now();
      this.voice = (this.voice ?? Promise.resolve()).then(async () => {
        if (Date.now() - since > 12_000) return; // too late to be of any use
        const audio = await speak(lang, text);
        for (const s of seats) if (s.aloud) s.send({ t: "say", id: l.id, lang, text, audio });
      }).catch((e) => console.error("read aloud:", e.message));
    }
  }

  /* ---- keeping what is said ---- */

  record() {
    if (!this.save || this.here.length < 2) return;
    if (!this.meeting) {
      const host = this.here.find((s) => this.runs(s)) ?? this.here[0];
      this.meeting = meetings.start({ room: this.id, team: this.meta.team, host: this.meta.host, user: this.meta.team ? null : this.meta.user, lang: host.info.lang });
      this.tell({ t: "save", on: true, meeting: this.meeting });
    }
    for (const s of this.here) meetings.attend(this.meeting, s.p, s.person, s.user, s.info.name, s.info.lang);
  }
  setSave(seat, on) {
    if (!this.runs(seat) || on === this.save) return;
    this.save = on;
    if (!this.meta.team) saved.save(this.id, on);
    this.tell({ t: "save", on, meeting: this.meeting, by: seat.info.name });
    this.record(); this.listen();
  }

  speaker(seat) {
    return new Speaker({
      id: () => this.n++,
      // Whoever hangs up right after a sentence still gets that sentence through.
      who: () => { if (seat.here && this.working()) { seat.who = { from: { ...seat.info, language: describe(seat.info.lang) }, to: this.targets(seat), words: this.words }; seat.whoAt = Date.now(); } return Date.now() - (seat.whoAt ?? 0) < GOODBYE ? seat.who : null; },
      history: (id) => this.history(id),
      line: (id, f) => this.line(seat, id, f),
      drop: (id) => this.drop(id),
      talking: (on) => this.tell({ t: "talking", p: seat.p, on }, seat),
      trouble: (e) => this.trouble(e),
    });
  }
  history(id) { return this.lines.filter((l) => l.id < id && l.final && l.heard).slice(-HISTORY).map((l) => ({ name: l.name, heard: l.heard, out: Object.values(l.out)[0] })); }
  /** A line as one person sees it: in their language. */
  view(l, seat) {
    const code = l.p !== seat.p && seat.info && Object.keys(l.out).find((c) => same(c, seat.info.lang));
    return { id: l.id, p: l.p, name: l.name, lang: l.lang, at: l.at, heard: l.heard, out: code ? l.out[code] : "", final: !!l.final, failed: !!l.failed };
  }
  line(seat, id, { ms, ...f }) {
    let l = this.lines.find((x) => x.id === id);
    if (!l) { l = { id, p: seat.p, name: seat.info?.name ?? "Guest", lang: seat.info?.lang ?? "en", at: Date.now(), heard: "", out: {}, keep: this.save && !!this.meeting }; this.lines.push(l); this.lines.sort((x, y) => x.id - y.id); if (this.lines.length > 2000) this.lines.shift(); }
    Object.assign(l, { failed: false }, f);
    l.out ??= {};
    for (const s of this.seats.values()) s.send({ t: "line", ...this.view(l, s) });
    if (l.final && l.heard && l.keep) meetings.keepLine(this.meeting, l);
    if (l.final && !l.failed) this.read(l);
    if (process.env.LOG_DELAY && ms) console.log(`line ${id}: ${ms} ms after the pause`);
  }
  drop(id) { const l = this.lines.find((x) => x.id === id); if (!l) return; this.lines = this.lines.filter((x) => x !== l); this.tell({ t: "drop", id }); if (l.keep) meetings.dropLine(this.meeting, id); }
  trouble(e) {
    if (Date.now() - (this.told ?? 0) < 10_000) return;
    this.told = Date.now();
    console.error("translator:", e.status ?? "", e.message);
    this.tell({ t: "trouble", kind: e.key ? "key" : e.status === 429 ? "busy" : "slow" });
  }

  /** Typed instead of spoken, or a correction of something that was misheard. */
  async write(seat, { text, fix }) {
    text = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
    const to = this.targets(seat), old = fix ? this.lines.find((l) => l.id === fix && l.p === seat.p) : null;
    if (!text || (fix && !old) || !this.others(seat).length) return;
    const id = old?.id ?? this.n++;
    if (!to.length || !this.working()) return this.line(seat, id, { heard: text, out: {}, final: true });
    this.line(seat, id, { heard: text, out: {}, final: false });
    try {
      const r = await interpret({ from: { ...seat.info, language: describe(seat.info.lang) }, to, words: this.words, history: this.history(id), text, signal: AbortSignal.timeout(12_000) });
      this.line(seat, id, { heard: text, out: r.out ?? {}, final: true });
    } catch (e) { this.trouble(e); this.line(seat, id, { failed: true, final: true }); }
  }

  second() {
    if (!this.working()) return;
    const free = this.unlimited(), why = spend(this.meta.host, this.meta.net, free);
    if (why) { this.stopped = why; this.tell({ t: "stopped", why }); this.listen(); return; }
    if (!free) for (const s of this.here) if (this.runs(s)) s.send({ t: "left", seconds: left(this.meta.host) });
  }
  dropped(seat) {
    seat.ws = null; seat.away = Date.now();
    seat.speaker?.flush();
    this.tell({ t: "away", p: seat.p }, seat);
    this.listen();
    seat.gone = setTimeout(() => this.leave(seat), HOLD);
  }
  leave(seat) {
    clearTimeout(seat.gone);
    if (this.seats.get(seat.p) !== seat) return;
    const last = seat.speaker; seat.ws = null;
    if (this.working()) { seat.who ??= { from: { ...seat.info, language: describe(seat.info.lang) }, to: [], words: this.words }; seat.whoAt = Date.now(); }
    last?.flush(); setTimeout(() => last?.close(), GOODBYE);
    this.seats.delete(seat.p);
    this.tell({ t: "gone", p: seat.p });
    this.listen();
    if (this.seats.size) return;
    live.delete(this.id); // and with it everything that wasn't saved
    if (this.meeting) setTimeout(() => void meetings.finish(this.meeting), GOODBYE - 1000);
  }
}

/** One browser window joins a call. */
export function join(ws, id, me) {
  const meta = saved.get(id);
  if (!meta) return ws.close(4004, "expired");
  if (!live.has(id)) live.set(id, new Room(id, meta));
  const r = live.get(id), seat = r.sit(ws, me);
  if (!seat) return ws.close(4003, "full");
  ws.alive = true;
  ws.on("pong", () => { ws.alive = true; });
  ws.on("message", (data, binary) => {
    if (ws.seat !== seat) return;
    if (binary) {
      if (seat.info?.mic && data.length === 3200 && r.working()) seat.speaker?.push(new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + 3200)));
      return;
    }
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (m.t === "hello") return r.hello(seat, m);
    if (!seat.info) return;
    if (m.t === "me") { const muted = seat.info.mic && m.mic === false; r.know(seat, m); if (muted) seat.speaker?.flush(); r.tell({ t: "peer", ...r.card(seat) }, seat); r.listen(); }
    else if (m.t === "rtc") r.seats.get(m.to)?.send({ t: "rtc", p: seat.p, page: seat.page, d: m.d });
    else if (m.t === "write") void r.write(seat, m);
    else if (m.t === "save") r.setSave(seat, m.on === true);
    else if (m.t === "bye") { ws.seat = null; seat.ws = null; r.leave(seat); ws.close(1000); }
  });
  ws.on("close", () => { if (ws.seat === seat && seat.ws === ws) r.dropped(seat); });
  ws.on("error", () => {});
}

setInterval(() => { for (const r of live.values()) { try { r.second(); } catch (e) { console.error("call", e); } } }, 1000).unref();
export const inCall = (id) => live.get(id)?.here.map((s) => s.info.name) ?? [];
/** A group's words changed while its call is on. */
export const reword = (team) => { for (const r of live.values()) if (r.meta.team === team) r.words = vocabulary(team); };
