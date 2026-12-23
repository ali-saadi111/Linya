// The call as the browser sees it: a direct line for the voice to each other person, and a line to our
// server that carries this person's voice to the interpreter and brings the written lines back.
import type { Mine, Ready } from "./ready";

export type Line = { id: number; p: number; name: string; lang: string; at: number; heard: string; out: string; final: boolean; failed: boolean };
export type Person = { p: number; page: string; name: string; lang: string; mic: boolean };
export type Phase = "waiting" | "connecting" | "connected" | "lost";
export type Closed = "expired" | "full" | "elsewhere" | "left";
export type State = {
  phase: Phase; you: number | null; runs: boolean; people: Person[]; streams: Record<number, MediaStream>; lines: Line[]; talking: number[]; translating: boolean;
  save: boolean; savedBy: string; meeting: string | null; left: number | null; stopped: string | null; ready: boolean; trouble: "key" | "busy" | "slow" | null; wentAway: string; reading: boolean; closed: Closed | null; since: number;
};

export class Call {
  state: State = { phase: "waiting", you: null, runs: false, people: [], streams: {}, lines: [], talking: [], translating: false, save: false, savedBy: "", meeting: null, left: null, stopped: null, ready: true, trouble: null, wentAway: "", reading: false, closed: null, since: 0 };
  level = 0;      // how loud the others are, 0 to 1
  myLevel = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private hush?: () => void;
  private ws: WebSocket | null = null;
  private page = crypto.randomUUID();
  private links = new Map<number, Link>();
  private work: Promise<unknown> = Promise.resolve();
  private ice: RTCIceServer[] = [];
  private mic = true;
  private over = false;
  private tries = 0;
  private troubleTimer?: ReturnType<typeof setTimeout>;

  constructor(private id: string, private me: Mine, private ready: Ready, private onChange: (s: State) => void, private aloud = false) {
    this.connect();
    this.listen().catch((e) => { if (!this.over) console.warn("microphone", e); });
  }
  private set(p: Partial<State>) { this.state = { ...this.state, ...p }; this.onChange(this.state); }
  private send(m: object) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  private about() { return { ...this.me, mic: this.mic, aloud: this.aloud }; }

  private connect() {
    const ws = (this.ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/ws/${this.id}`));
    ws.binaryType = "arraybuffer";
    ws.onopen = () => { this.tries = 0; this.send({ t: "hello", page: this.page, ...this.about() }); };
    ws.onmessage = (e) => { const m = JSON.parse(e.data); this.work = this.work.then(() => this.receive(m)).catch((x) => console.warn("call", x)); };
    ws.onclose = (e) => {
      if (this.over || this.ws !== ws) return;
      const why = ({ 4003: "full", 4004: "expired", 4009: "elsewhere" } as const)[e.code as 4003];
      if (why) return this.end(why);
      this.set({ translating: false, talking: [] });
      setTimeout(() => { if (!this.over) this.connect(); }, Math.min(5000, 400 * 2 ** this.tries++));
    };
  }
  private async receive(m: any) {
    if (this.over) return;
    switch (m.t) {
      case "welcome": {
        this.ice = m.ice;
        this.set({ you: m.you, runs: m.runs, lines: m.lines, save: m.save, meeting: m.meeting, left: m.left, stopped: m.stopped, ready: m.ready });
        for (const p of this.links.keys()) if (!m.people.some((x: Person) => x.p === p)) this.part(p);
        for (const x of m.people) await this.meet(x);
        return;
      }
      case "peer": { const { t, fresh, ...person } = m; return this.meet(person); }
      case "gone": { const who = this.state.people.find((x) => x.p === m.p); this.part(m.p); return this.set({ wentAway: who?.name ?? "" }); }
      case "rtc": return this.links.get(m.p)?.signal(m.d);
      case "listen": return this.set({ translating: m.on, ...(m.on ? {} : { talking: [] }) });
      case "talking": return this.set({ talking: [...this.state.talking.filter((p) => p !== m.p), ...(m.on ? [m.p] : [])] });
      case "line": { const { t, ...l } = m, i = this.state.lines.findIndex((x) => x.id === l.id), lines = this.state.lines.slice(); if (i < 0) { lines.push(l); lines.sort((a, b) => a.id - b.id); } else lines[i] = l; return this.set({ lines }); }
      case "drop": return this.set({ lines: this.state.lines.filter((l) => l.id !== m.id) });
      case "save": return this.set({ save: m.on, meeting: m.meeting, savedBy: m.by ?? "" });
      case "say": this.queue = this.queue.then(() => this.read(m)).catch((x) => console.warn("read aloud", x)); return;
      case "left": return this.set({ left: m.seconds });
      case "stopped": return this.set({ stopped: m.why });
      case "trouble": clearTimeout(this.troubleTimer); this.troubleTimer = setTimeout(() => this.set({ trouble: null }), 8000); return this.set({ trouble: m.kind });
    }
  }
  /** Someone is here, or something about them changed. */
  private async meet(x: Person) {
    this.set({ people: [...this.state.people.filter((o) => o.p !== x.p), x].sort((a, b) => a.p - b.p), wentAway: "" });
    let l = this.links.get(x.p);
    if (l?.page !== x.page) {
      l?.drop();
      // Whoever came first makes the offer, so the two sides never collide.
      l = new Link(x.page, this.state.you! < x.p, this.ready, this.ice, (d) => this.send({ t: "rtc", to: x.p, d }), () => this.lines(), (s) => this.set({ streams: { ...this.state.streams, [x.p]: s } }));
      this.links.set(x.p, l);
    }
    this.lines();
    await l!.begin();
  }
  private part(p: number) {
    this.links.get(p)?.drop(); this.links.delete(p);
    const { [p]: _, ...streams } = this.state.streams;
    this.set({ people: this.state.people.filter((x) => x.p !== p), talking: this.state.talking.filter((x) => x !== p), streams });
    this.lines();
  }
  /** The call is as good as its best line. */
  private lines() {
    if (this.over) return;
    const all = [...this.links.values()].map((l) => l.state), phase: Phase = !all.length ? "waiting" : all.includes("connected") ? "connected" : all.includes("lost") ? "lost" : "connecting";
    this.set({ phase, ...(phase === "connected" && !this.state.since ? { since: Date.now() } : {}) });
  }
  /** Sends this person's voice, straight from the microphone, before the call squeezes it. */
  private async listen() {
    const { ctx, mic } = this.ready;
    await ctx.audioWorklet.addModule("/tap.js");
    if (this.over) return;
    const src = ctx.createMediaStreamSource(mic), tap = new AudioWorkletNode(ctx, "tap");
    src.connect(tap).connect(ctx.destination); // silent, but keeps it running
    tap.port.onmessage = ({ data }) => {
      this.myLevel = Math.max(data.peak, this.myLevel * 0.6);
      if (this.mic && this.state.translating && this.ws?.readyState === 1 && this.ws.bufferedAmount < 200_000) this.ws.send(data.pcm);
      let p = 0; for (const l of this.links.values()) p = Math.max(p, l.loud());
      this.level = Math.max(p, this.level * 0.6);
    };
  }

  setMic(on: boolean) { this.mic = on; this.ready.mic.getAudioTracks().forEach((t) => { t.enabled = on; }); this.send({ t: "me", ...this.about() }); }
  setAloud(on: boolean) { this.aloud = on; if (!on) this.hush?.(); this.send({ t: "me", ...this.about() }); }
  /** Plays one translated line. The others get quieter meanwhile. Without a recording, the browser's own voice reads it. */
  private async read({ audio, text, lang }: { audio: string | null; text: string; lang: string }) {
    if (this.over || !this.aloud) return;
    const { ctx } = this.ready, sound = audio ? await ctx.decodeAudioData(Uint8Array.from(atob(audio), (c) => c.charCodeAt(0)).buffer) : null;
    if (this.over || !this.aloud || (!sound && !("speechSynthesis" in window))) return;
    this.set({ reading: true });
    await new Promise<void>((done) => {
      const limit = setTimeout(() => this.hush?.(), sound ? sound.duration * 1000 + 2000 : 20_000);
      if (sound) {
        const src = ctx.createBufferSource(); src.buffer = sound; src.connect(ctx.destination); src.onended = () => this.hush?.();
        this.hush = () => { this.hush = undefined; clearTimeout(limit); src.onended = null; try { src.stop(); } catch {} done(); };
        src.start();
      } else {
        const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.onend = u.onerror = () => this.hush?.();
        this.hush = () => { this.hush = undefined; clearTimeout(limit); u.onend = u.onerror = null; speechSynthesis.cancel(); done(); };
        speechSynthesis.speak(u);
      }
    });
    if (!this.over) this.set({ reading: false });
  }
  setSave(on: boolean) { this.send({ t: "save", on }); }
  write(text: string, fix?: number) { this.send({ t: "write", text, fix }); }
  leave() { this.send({ t: "bye" }); this.end("left"); }
  /** The window is closing. */
  away() { this.send({ t: "bye" }); }
  end(closed: Closed) {
    if (this.over) return;
    this.over = true; this.hush?.();
    for (const l of this.links.values()) l.drop();
    this.links.clear();
    const ws = this.ws; setTimeout(() => ws?.close(), 200);
    this.ready.mic.getTracks().forEach((t) => t.stop()); void this.ready.ctx.close();
    clearTimeout(this.troubleTimer);
    this.set({ closed, streams: {}, phase: "waiting", talking: [] });
  }
}

type Signal = { pid?: string; desc?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit; again?: true };
/** The direct line to one other person. */
class Link {
  state: "connecting" | "connected" | "lost" = "connecting";
  private pc: RTCPeerConnection | null = null;
  private pid = "";
  private early: { pid: string; ice: RTCIceCandidateInit }[] = [];
  private work: Promise<unknown> = Promise.resolve();
  private meter?: { an: AnalyserNode; buf: Float32Array<ArrayBuffer>; src: MediaStreamAudioSourceNode };
  constructor(readonly page: string, private offers: boolean, private ready: Ready, private ice: RTCIceServer[], private send: (d: Signal) => void, private changed: () => void, private voice: (s: MediaStream) => void) {}

  async begin() { if (this.offers && (!this.pc || this.pc.signalingState === "have-local-offer")) await this.offer(false); }
  loud() { if (!this.meter) return 0; this.meter.an.getFloatTimeDomainData(this.meter.buf); let p = 0; for (const v of this.meter.buf) p = Math.max(p, Math.abs(v)); return p; }
  drop() {
    if (this.pc) { this.pc.onconnectionstatechange = this.pc.onicecandidate = this.pc.ontrack = null; this.pc.close(); }
    this.pc = null; this.pid = ""; this.early = []; this.meter?.src.disconnect(); this.meter = undefined;
  }
  private make(pid: string) {
    const pc = (this.pc = new RTCPeerConnection({ iceServers: this.ice }));
    this.pid = pid;
    pc.ontrack = (e) => {
      const stream = new MediaStream([e.track]); this.voice(stream);
      const src = this.ready.ctx.createMediaStreamSource(stream), an = this.ready.ctx.createAnalyser();
      an.fftSize = 512; src.connect(an); this.meter = { an, src, buf: new Float32Array(512) };
    };
    pc.onicecandidate = (e) => { if (e.candidate) this.send({ pid, ice: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === "connected") { this.state = "connected"; this.changed(); }
      else if (s === "disconnected" || s === "failed") {
        this.state = "lost"; this.changed();
        if (s === "failed") { if (this.offers) this.work = this.work.then(() => this.offer(true)).catch(() => {}); else this.send({ again: true }); }
      }
    };
    return pc;
  }
  private async offer(restart: boolean) {
    if (this.pc?.signalingState === "have-local-offer") return this.send({ pid: this.pid, desc: this.pc.localDescription!.toJSON() }); // they may have missed it
    if (this.pc && !restart) return;
    if (!this.pc) this.make(crypto.randomUUID()).addTransceiver(this.ready.mic.getAudioTracks()[0], { direction: "sendrecv" });
    else this.pc.restartIce();
    await this.pc!.setLocalDescription();
    this.send({ pid: this.pid, desc: this.pc!.localDescription!.toJSON() });
  }
  async signal(d: Signal) {
    if (d.again && this.offers) return this.offer(true);
    if (d.desc && d.pid) {
      if (d.desc.type === "offer") {
        if (d.pid !== this.pid) { const kept = this.early; this.drop(); this.early = kept; this.make(d.pid); }
        else if (this.pc!.signalingState !== "stable") return;
        else if (this.pc!.remoteDescription?.sdp === d.desc.sdp) return this.send({ pid: this.pid, desc: this.pc!.localDescription!.toJSON() }); // our answer got lost
      } else if (d.pid !== this.pid || this.pc?.signalingState !== "have-local-offer") return;
      const pc = this.pc!;
      await pc.setRemoteDescription(d.desc);
      for (const e of this.early.splice(0)) if (e.pid === this.pid) await pc.addIceCandidate(e.ice).catch(() => {});
      if (d.desc.type === "offer") {
        const t = pc.getTransceivers()[0]; t.direction = "sendrecv"; await t.sender.replaceTrack(this.ready.mic.getAudioTracks()[0]);
        await pc.setLocalDescription();
        this.send({ pid: this.pid, desc: pc.localDescription!.toJSON() });
      }
      if (pc.connectionState === "connected") pc.onconnectionstatechange?.(new Event("check")); // a repaired line can come back without saying so
    } else if (d.ice && d.pid) {
      if (d.pid === this.pid && this.pc?.remoteDescription) await this.pc.addIceCandidate(d.ice).catch(() => {});
      else this.early.push({ pid: d.pid, ice: d.ice });
    }
  }
}
