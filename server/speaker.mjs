// Listens to one person, cuts their speech where they really pause, and has each piece interpreted.
import { interpret } from "./gemini.mjs";
import { FRAME, Vad } from "./vad.mjs";

const MS = 32;               // one frame
const BEFORE = 10;           // frames kept from before the voice starts, so the first sound isn't cut off
const HEAD_START = 250;      // after this much silence, begin the careful translation in case they're done
const PAUSE = 640;           // this much silence ends a piece
const SHORT_PAUSE = 380;     // the same for someone who has been talking for a while
const LONG = 7000, LIMIT = 15_000;
const JOIN = 2000, JOINED = 16_000; // an unfinished sentence is joined with what follows within this time
const FIRST_DRAFT = 1300, NEXT_DRAFT = 2200;

const join = (parts) => { const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };

export class Speaker {
  vad = new Vad();
  rest = new Int16Array(0);
  before = [];
  now = null;      // the piece being spoken
  last = null;     // the piece before it
  work = Promise.resolve();
  behind = 0;
  closed = false;

  /**
   * who(): { from, to } or null when nothing should be translated
   * history(id): the lines before this one
   * line(id, fields), drop(id), talking(on), trouble(error), id(): next line number
   */
  constructor(on) { this.on = on; }

  push(pcm) {
    if (this.closed || this.behind > 100) return; // a server that can't keep up skips sound instead of falling further behind
    this.behind++;
    this.work = this.work.then(() => this.take(pcm)).catch((e) => console.error("speaker", e)).finally(() => { this.behind--; });
  }
  async take(pcm) {
    const all = join([this.rest, pcm]);
    let i = 0;
    for (; i + FRAME <= all.length && !this.closed; i += FRAME) { const f = all.slice(i, i + FRAME); this.frame(f, await this.vad.hear(f)); }
    this.rest = all.slice(i);
  }

  frame(f, voice) {
    const p = this.now;
    if (!p) {
      this.before.push(f);
      if (this.before.length > BEFORE) this.before.shift();
      this.hot = voice > 0.5 ? (this.hot ?? 0) + 1 : 0;
      if (this.hot >= 3) this.begin();
      return;
    }
    p.frames.push(f); p.voices.push(voice);
    p.ms = p.frames.length * MS;
    if (voice > 0.35) {
      p.voiced += MS; p.silence = 0; p.end = p.frames.length;
      if (p.early && ++p.resumed >= 3) { p.early.stop.abort(); p.early = null; } // they weren't done after all
    } else {
      p.silence += MS;
      if (!p.early && p.silence >= HEAD_START && p.voiced > 250) { p.resumed = 0; p.early = this.careful(p); }
    }
    const pause = p.voiced < 700 ? PAUSE + 160 : p.ms > LONG ? SHORT_PAUSE : PAUSE;
    if (p.silence >= pause) return this.finish(p);
    if (p.ms >= LIMIT) return this.split(p);
    if (p.voiced >= FIRST_DRAFT && !p.drafting && p.ms - (p.draftAt ?? -Infinity) >= NEXT_DRAFT) void this.draft(p);
  }

  begin(frames = this.before, voices = []) {
    this.now = { id: this.on.id(), at: Date.now(), frames, voices: voices.length ? voices : frames.map(() => 0), ms: frames.length * MS, voiced: voices.length ? voices.filter((v) => v > 0.35).length * MS : 96, silence: 0, end: frames.length, resumed: 0, result: null, before: this.last };
    this.before = []; this.hot = 0;
    this.on.talking(true);
  }
  finish(p) {
    this.now = null;
    this.last = p;
    p.closedAt = Date.now();
    this.on.talking(false);
    if (p.voiced < 200) { p.result = Promise.resolve(null); this.on.drop(p.id); return; }
    p.result = this.settle(p, p.early ?? this.careful(p));
  }
  /** Someone who doesn't pause is cut at the quietest moment of the last two seconds, not in the middle of a word. */
  split(p) {
    const from = p.voices.length - Math.round(2000 / MS);
    let cut = p.voices.length - 1;
    for (let i = from; i < p.voices.length; i++) if (p.voices[i] < p.voices[cut]) cut = i;
    const frames = p.frames.splice(cut), voices = p.voices.splice(cut);
    p.end = p.frames.length; p.early?.stop.abort(); p.early = null;
    this.finish(p);
    this.begin(frames, voices);
  }

  /** The sound of this piece, together with the unfinished sentence it belongs to, if there is one. */
  async sound(p, wait) {
    const own = join(p.frames.slice(0, Math.min(p.frames.length, p.end + 6)));
    const b = p.before;
    if (!b || b.into || p.at - (b.closedAt ?? 0) > JOIN) return own;
    const r = wait ? await b.result : b.known;
    if (!r || r.done || (b.pcm.length + own.length) / 16 > JOINED) return own;
    p.head = b.head ?? b;
    return join([b.pcm, new Int16Array(1600), own]);
  }
  careful(p) {
    const stop = new AbortController();
    const run = async () => {
      const pcm = await this.sound(p, true);
      p.pcm = pcm;
      return this.ask(p, pcm, false, AbortSignal.any([stop.signal, AbortSignal.timeout(12_000)]));
    };
    const done = run().then((r) => ({ r }), (e) => ({ e }));
    return { stop, done };
  }
  async settle(p, job) {
    let { r, e } = await job.done;
    if (e && !e.key && !this.closed) ({ r, e } = await this.careful(p).done); // once more: networks hiccup
    if (this.closed) return null;
    const id = (p.head ?? p).id;
    if (p.head && r?.out) { this.on.drop(p.id); p.head.into = p.head !== p; }
    p.over = true;
    if (e) { this.on.trouble(e); this.on.line(id, { failed: true, final: true }); return null; }
    if (!r?.out) { if (!p.head) this.on.drop(p.id); return null; }
    p.known = r;
    this.on.line(id, { heard: r.heard, out: r.out, final: true, ms: Date.now() - p.closedAt });
    return r;
  }
  async draft(p) {
    p.drafting = true; p.draftAt = p.ms;
    try {
      const r = await this.ask(p, await this.sound(p, false), true, AbortSignal.timeout(6000));
      if (r?.out) this.show(p, r);
    } catch (e) { if (e.key) this.on.trouble(e); } // a missed draft doesn't matter, the careful one follows
    p.drafting = false;
  }
  show(p, r) { if (!p.over && !this.closed) this.on.line((p.head ?? p).id, { heard: r.heard, out: r.out, final: false }); }
  async ask(p, pcm, draft, signal) {
    const who = this.on.who();
    if (!who) return null;
    return interpret({ ...who, history: this.on.history((p.head ?? p).id), pcm, draft, signal, onText: draft ? undefined : (r) => { if (p === this.last && !signal.aborted) this.show(p, r); } });
  }

  /** Muted or left: finish what was already said. */
  flush() { this.work = this.work.then(() => { if (this.now) this.finish(this.now); this.before = []; this.hot = 0; }); }
  close() { this.closed = true; this.now?.early?.stop.abort(); }
}
