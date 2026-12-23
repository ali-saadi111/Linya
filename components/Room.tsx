"use client";
import { Check, Copy, Download, FileText, Keyboard, Link2, Mic, MicOff, PhoneOff, Send, UserPlus, Volume2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Call, type State } from "@/lib/call";
import { sameLanguage } from "@/lib/languages";
import { take } from "@/lib/ready";
import { fill, workFor } from "@/lib/work";
import { wordsFor, type Words } from "@/lib/words";
import { Go, WhatsApp } from "./Bits";
import { Conversation } from "./Conversation";
import { Wave } from "./Live";
import { Mark } from "./Mark";
import { MeForm, useMe } from "./MeForm";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

const wantsAloud = () => { try { return localStorage.getItem("linya.aloud") === "1"; } catch { return false; } };

export function Room({ id, host, found, team, saves }: { id: string; host: string; found: boolean; team: boolean; saves: boolean }) {
  const { me, setMe, w } = useMe();
  const [mine, setMine] = useState(false), [s, setS] = useState<State | null>(null), [mic, setMic] = useState(true), [writing, setWriting] = useState(false);
  const [blocked, setBlocked] = useState(false), [, tick] = useState(0);
  const [copied, setCopied] = useState(false), [told, setTold] = useState(""), [aloud, setAloud] = useState(false);
  const call = useRef<Call | null>(null), was = useRef("");

  const begin = useCallback(() => {
    const r = take(); if (!r || call.current) return;
    let m = me; try { m = JSON.parse(localStorage.getItem("linya.me")!) ?? me; } catch {}
    call.current = new Call(id, m, r, setS, wantsAloud()); setMic(true); setAloud(wantsAloud());
  }, [id, me]);
  useEffect(() => { begin(); }, [begin]); // straight from the start button: the microphone is already open
  useEffect(() => { fetch(`/api/rooms/${id}`).then((r) => r.json()).then((d) => setMine(!!d.mine), () => {}); }, [id]);
  useEffect(() => {
    const bye = () => call.current?.away();
    addEventListener("pagehide", bye);
    return () => { removeEventListener("pagehide", bye); bye(); call.current?.end("left"); };
  }, []);
  const on = !!s && !s.closed;
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    let lock: WakeLockSentinel | undefined;
    const wake = () => { if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((l) => { lock = l; }, () => {}); };
    wake(); document.addEventListener("visibilitychange", wake);
    return () => { clearInterval(id); void lock?.release(); document.removeEventListener("visibilitychange", wake); };
  }, [on]);
  useEffect(() => { if (!s?.savedBy) return; setTold(`${s.save}`); const i = setTimeout(() => setTold(""), 7000); return () => clearTimeout(i); }, [s?.savedBy, s?.save]);
  useEffect(() => { if (s?.phase === "connected" && was.current !== "connected") chime(); was.current = s?.phase === "waiting" ? "" : s?.phase === "connected" ? "connected" : was.current; }, [s?.phase]);

  const t = workFor(me.lang);
  if (!found) return <Door><h1>{w.gone}</h1><p className="lead">{w.goneT}</p><Link className="button" href="/start">{w.start}<Go /></Link></Door>;

  if (!s || (s.closed && s.closed !== "left"))
    return (
      <Door>
        <h1>{team ? host : mine ? w.start : w.invited(host)}</h1>{!mine && !team && <p className="lead">{w.invitedT(host)}</p>}
        {s?.closed && <p className="error" role="alert">{s.closed === "full" ? w.full : s.closed === "elsewhere" ? w.elsewhere : w.gone}</p>}
        <MeForm me={me} setMe={setMe} w={w} label={w.join} busyLabel={w.joining} note={saves ? `${t.isSaved} ${w.consent.split(/(?<=\.) /)[0]}` : w.consent} go={async () => { call.current = null; begin(); }} />
      </Door>
    );

  const W = wordsFor(me.lang), names = s.people.map((x) => x.name).join(", ") || s.wentAway || host;
  if (s.closed) return <Ended s={s} t={t} w={W} me={me} again={() => { call.current = null; setS(null); }} />;

  const together = s.phase !== "waiting", same = !s.save && s.people.length > 0 && s.people.every((x) => sameLanguage(x.lang, me.lang));
  const seconds = s.since ? Math.floor((Date.now() - s.since) / 1000) : 0, status = s.phase === "connecting" ? W.connecting : s.phase === "lost" ? W.lost : s.phase === "connected" ? clock(seconds) : "";
  const alert = s.stopped ? `${W.outT}. ${W.outP}` : !s.ready || s.trouble === "key" ? W.key : told ? fill(s.save ? t.savedOn : t.savedOff, s.savedBy) : s.trouble ? W.busy : s.wentAway ? W.left(s.wentAway) : "";
  const free = s.left !== null && s.left <= 120 && together && s.translating;
  const wave = <Wave theirs={together ? () => call.current?.level ?? 0 : undefined} mine={() => (mic ? call.current?.myLevel ?? 0 : 0)} />;
  const leave = <Control label={W.leave} end onClick={() => call.current?.leave()} icon={<PhoneOff />} />;
  if (!together)
    return <main className="purple door waiting"><header className="top"><Mark away /></header><section>
      {alert && <p className="alert" role="status">{alert}</p>}{s.runs ? <Invite id={id} name={team ? host : me.name} w={W} note={s.save ? t.isSaved : ""} /> : <h1>{W.waitHost(host)}</h1>}
      {wave}<div className="controls">{leave}</div></section></main>;
  return (
    <main className="purple room">
      {Object.entries(s.streams).map(([p, stream]) => <Voice key={p} stream={stream} quiet={s.reading} play={blocked} stuck={() => setBlocked(true)} />)}
      <header className="bar"><Mark away />
        <ul className="here" aria-label={names}>{s.people.map((x) => <li key={x.p} className={s.talking.includes(x.p) ? "talks" : ""}><b dir="auto">{x.name}</b>{!x.mic && <MicOff size={15} aria-label={W.muted(x.name)} />}</li>)}<li className="clock" role="status">{status}</li></ul>
        <div>{free && <span className="left">{W.minLeft(clock(s.left!))}</span>}{s.save && <span className="rec" title={t.isSaved}><FileText size={16} aria-hidden="true" /><span>{t.notes}</span></span>}</div></header>
      <div className="notes-top">{alert && <p className="alert" role="status">{alert}</p>}
        {blocked && <button type="button" className="button" onClick={() => setBlocked(false)}>{W.tapHear}</button>}</div>
      <Conversation lines={s.lines} you={s.you ?? 0} people={s.people} talking={s.talking} w={W} myLang={me.lang} empty={same ? W.sameLang : W.empty(names)} fix={(l, x) => call.current?.write(x, l)} />
      {wave}
      <footer>
        {writing && <form className="write" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget, x = String(new FormData(f).get("t")).trim(); if (x) call.current?.write(x); f.reset(); }}>
          <input name="t" autoFocus autoComplete="off" maxLength={500} dir="auto" placeholder={W.typeHere} aria-label={W.typeHere} /><button aria-label={W.sendMsg}><Send className="turn" size={22} aria-hidden="true" /></button></form>}
        <div className="controls" role="toolbar">
          <Control label={mic ? W.mute : W.unmute} on={!mic} off={!mic} onClick={() => { call.current?.setMic(!mic); setMic(!mic); }} icon={mic ? <Mic /> : <MicOff />} />
          <Control label={W.aloud} on={aloud} onClick={() => { const x = !aloud; call.current?.setAloud(x); setAloud(x); try { localStorage.setItem("linya.aloud", x ? "1" : "0"); } catch {} }} icon={<Volume2 />} />
          <Control label={W.type} on={writing} onClick={() => setWriting(!writing)} icon={<Keyboard />} />
          {s.runs && <><Control label={t.notes} on={s.save} onClick={() => call.current?.setSave(!s.save)} icon={<FileText />} />
            <Control label={copied ? W.copied : W.copy} onClick={() => navigator.clipboard.writeText(`${location.origin}/call/${id}`).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); }, () => {})} icon={copied ? <Check /> : <UserPlus />} /></>}{leave}
        </div>
      </footer>
    </main>
  );
}

/** One other person's voice. */
function Voice({ stream, quiet, play, stuck }: { stream: MediaStream; quiet: boolean; play: boolean; stuck: () => void }) {
  const a = useRef<HTMLAudioElement>(null);
  useEffect(() => { if (a.current && a.current.srcObject !== stream) a.current.srcObject = stream; if (!play) a.current?.play().catch((e) => { if (e.name === "NotAllowedError") stuck(); }); }, [stream, play]); // eslint-disable-line
  useEffect(() => { if (a.current) a.current.volume = quiet ? 0.25 : 1; }, [quiet]);
  return <audio ref={a} autoPlay />;
}
/** Every page with one thing to do on it. */
const Door = ({ children }: { children: React.ReactNode }) => <div className="purple door"><header className="top"><Mark /></header><main>{children}</main></div>;
const Control = ({ label, icon, onClick, on, off, end }: { label: string; icon: React.ReactNode; onClick: () => void; on?: boolean; off?: boolean; end?: boolean }) =>
  <button type="button" className={end ? "end" : off ? "off" : ""} aria-pressed={on} onClick={onClick}><i aria-hidden="true">{icon}</i><span>{label}</span></button>;

function Invite({ id, name, w, note }: { id: string; name: string; w: Words; note: string }) {
  const [link, setLink] = useState(""), [copied, setCopied] = useState(false);
  useEffect(() => setLink(`${location.origin}/call/${id}`), [id]);
  return <><h1>{w.send}</h1>
    <div className="card">
      <a className="button" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${w.invite(name)} ${link}`)}`}><WhatsApp />{w.whatsapp}</a>
      <div className={`link ${copied ? "copied" : ""}`}><Link2 size={20} aria-hidden="true" /><input readOnly value={link} dir="ltr" aria-label={w.copy} onFocus={(e) => e.target.select()} />
        <button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); })}>{copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}{copied ? w.copied : w.copy}</button></div>
      <p className="note">{w.sendT}{note && <> {note}</>}</p></div></>;
}

function Ended({ s, t, w, me, again }: { s: State; t: ReturnType<typeof workFor>; w: Words; me: { name: string; lang: string }; again: () => void }) {
  const lines = s.lines.filter((l) => l.heard || l.out);
  const save = () => {
    const x = lines.map((l) => `${l.name}: ${l.out || l.heard}${l.out && l.heard !== l.out ? `\n    ${l.heard}` : ""}`).join("\n\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([`\ufeff${x}\n`], { type: "text/plain;charset=utf-8" })); a.download = `linya-${new Date().toISOString().slice(0, 10)}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return <Door><h1>{w.ended}</h1>
    <div className="card">{s.meeting && <Link href={`/notes/${s.meeting}`} className="button"><FileText size={21} aria-hidden="true" />{t.seeNotes}</Link>}
      <button className={`button ${s.meeting ? "white" : ""}`} onClick={again}>{w.again}{!s.meeting && <Go />}</button><Link href="/start" className="button white">{w.newCall}</Link>
      {lines.length > 0 && <button className="button white" onClick={save}><Download size={20} aria-hidden="true" />{t.getTranscript}</button>}{lines.length > 0 && !s.meeting && <p className="note">{w.keep}</p>}</div></Door>;
}

/** Two soft notes when the other person arrives. */
function chime() {
  try {
    const c = new AudioContext(), g = c.createGain(); g.connect(c.destination);
    [523, 784].forEach((f, i) => { const o = c.createOscillator(), at = c.currentTime + i * 0.13; o.frequency.value = f; o.connect(g); o.start(at); o.stop(at + 0.16); });
    g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.linearRampToValueAtTime(0.09, c.currentTime + 0.03); g.gain.linearRampToValueAtTime(0.0001, c.currentTime + 0.32);
    setTimeout(() => void c.close(), 600);
  } catch {}
}
