"use client";
import { CalendarDays, Check, Pencil, Phone, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ask, day, inMine, type Brief, type Task } from "@/lib/api";
import { workFor, type Work } from "@/lib/work";
import type { Words } from "@/lib/words";
import { Mark } from "./Mark";

/** The frame of every page behind the start page. */
export function Page({ w, t, title, under, actions, children, user, print }: { w: Words; t: Work; title: React.ReactNode; under?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; user?: boolean; print?: boolean }) {
  return <div className={`desk ${print ? "paper" : ""}`}>
    <header className="purple desk-top"><div className="top"><Mark /><nav>{user === false ? <Link href="/login" className="always">{t.login}</Link> : <Link href="/space" className="always">{t.space}</Link>}<Link href="/start" className={`button small ${user === false ? "extra" : "short"}`} aria-label={w.start}><Phone size={21} aria-hidden="true" /><span>{w.start}</span></Link></nav></div>
      <div className="desk-title"><div><h1>{title}</h1>{under && <p>{under}</p>}</div>{actions && <div className="actions">{actions}</div>}</div></header>
    <main>{children}</main></div>;
}
export const Switch = ({ on, set, label, more }: { on: boolean; set: (v: boolean) => void; label: string; more?: string }) =>
  <button type="button" role="switch" aria-checked={on} className="switch" onClick={() => set(!on)}><span><b>{label}</b>{more && <small>{more}</small>}</span><i aria-hidden="true" /></button>;
export function Tabs<T extends string>({ of, now, set }: { of: [T, string, number?][]; now: T; set: (v: T) => void }) {
  return <div className="tabs" role="tablist">{of.map(([k, label, n]) => <button key={k} type="button" role="tab" aria-selected={now === k} onClick={() => set(k)}>{label}{!!n && <span>{n}</span>}</button>)}</div>;
}
/** Asks once more before something is gone. */
export function Sure({ label, ask: question, yes, cancel, go }: { label: string; ask: string; yes: string; cancel: string; go: () => void }) {
  const [on, setOn] = useState(false);
  if (!on) return <button type="button" className="quiet red" onClick={() => setOn(true)}><Trash2 size={18} aria-hidden="true" />{label}</button>;
  return <div className="sure" role="alert"><p>{question}</p><button type="button" className="button red" onClick={go}>{yes}</button><button type="button" className="button white" onClick={() => setOn(false)}>{cancel}</button></div>;
}
export function CopyLink({ link, w }: { link: string; w: Words }) {
  const [done, setDone] = useState(false);
  return <div className={`link ${done ? "copied" : ""}`}><input readOnly value={link} dir="ltr" aria-label={w.copy} onFocus={(e) => e.target.select()} /><button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => { setDone(true); setTimeout(() => setDone(false), 2500); })}>{done && <Check size={18} aria-hidden="true" />}{done ? w.copied : w.copy}</button></div>;
}

export function MeetingRow({ m, lang, w }: { m: Brief; lang: string; w: Words }) {
  const t = workFor(lang);
  return <li><Link href={`/notes/${m.id}`} className="meeting"><time dateTime={new Date(m.started).toISOString()}><b>{day(m.started, lang, { day: "numeric" })}</b>{day(m.started, lang, { month: "short" })}</time>
    <span><b><bdi>{(m.state === "ready" && inMine(m.titles, lang, m.lang)) || m.title || m.people.join(", ")}</bdi></b><small><bdi>{m.teamName ? `${m.teamName}: ` : ""}{m.people.join(", ")}</bdi></small></span>
    {m.state === "live" ? <em className="on">{t.nowIn.split(":")[0]}</em> : m.state === "writing" ? <em>{t.writing}</em> : null}</Link></li>;
}

/** One thing to do: tick it off, correct it, or remove it. */
export function TaskRow({ k, lang, w, changed, fixed }: { k: Task; lang: string; w: Words; changed: () => void; fixed?: boolean }) {
  const t = workFor(lang), [edit, setEdit] = useState(false), [done, setDone] = useState(k.done), said = inMine(k.text, lang) ?? "", late = !!k.due && !done && k.due < new Date().toLocaleDateString("sv");
  if (edit) return <li><TaskForm lang={lang} w={w} first={{ text: said, who: k.who, due: k.due }} close={() => setEdit(false)} send={async (v) => { await ask(`/tasks/${k.id}`, { who: v.who, due: v.due, ...(v.text !== said ? { text: v.text, lang } : {}) }); setEdit(false); changed(); }} /></li>;
  return <li className={`task ${done ? "done" : ""}`}>
    <button type="button" role="checkbox" aria-checked={done} aria-label={said} disabled={fixed} onClick={async () => { setDone(!done); const r = await ask(`/tasks/${k.id}`, { done: !done }); if (!r.ok) setDone(done); changed(); }}>{done && <Check size={18} strokeWidth={3} aria-hidden="true" />}</button>
    <div><p><bdi>{said}</bdi></p>{(k.who || k.due || k.teamName) && <small>{k.who && <b>{k.who}</b>}{k.due && <span className={late ? "late" : ""}><CalendarDays size={15} aria-hidden="true" />{day(Date.parse(k.due), lang, { day: "numeric", month: "short" })}</span>}{k.teamName && <span>{k.teamName}</span>}</small>}</div>
    {!fixed && <span className="tools"><button type="button" aria-label={t.rename} title={t.rename} onClick={() => setEdit(true)}><Pencil size={17} aria-hidden="true" /></button><button type="button" aria-label={t.del} title={t.del} onClick={async () => { await ask(`/tasks/${k.id}/delete`, {}); changed(); }}><X size={19} aria-hidden="true" /></button></span>}
  </li>;
}
export function TaskForm({ lang, w, send, first, close, people }: { lang: string; w: Words; send: (v: { text: string; who: string; due: string }) => Promise<void>; first?: { text: string; who: string; due: string }; close?: () => void; people?: string[] }) {
  const t = workFor(lang);
  return <form className="task-form" onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget, d = new FormData(f); await send({ text: String(d.get("text")), who: String(d.get("who")), due: String(d.get("due")) }); if (!first) f.reset(); }}>
    <input className="line-in wide" name="text" required maxLength={600} dir="auto" placeholder={t.addTask} aria-label={t.addTask} defaultValue={first?.text} autoFocus={!!first} />
    <input className="line-in" name="who" maxLength={80} placeholder={t.who} aria-label={t.who} list="who" defaultValue={first?.who} /><input className="line-in" type="date" name="due" aria-label={t.due} title={t.due} defaultValue={first?.due} />
    <button className="button small">{first ? w.save : t.add}</button>{close && <button type="button" className="quiet" onClick={close}>{w.cancel}</button>}
    {people && <datalist id="who">{people.map((p) => <option key={p} value={p} />)}</datalist>}</form>;
}
