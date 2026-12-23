"use client";
import { Crown, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ask, day, inMine, useData, type Brief, type Task } from "@/lib/api";
import { findLanguage } from "@/lib/languages";
import { fill, workFor } from "@/lib/work";
import { Flag, Go } from "./Bits";
import { useMe } from "./MeForm";
import { CopyLink, MeetingRow, Page, Sure, Tabs, TaskForm, TaskRow } from "./Page";

type Data = { id: string; name: string; owner: boolean; code: string; room: string; here: string[]; people: { id: string; name: string; lang: string; owner: boolean; you: boolean }[]; words: { id: number; word: string; note: string }[]; tasks: Task[]; meetings: Brief[] };
type Found = { meeting: string; name: string; heard: string; out: Record<string, string>; at: number; title: string }[];
export function Team({ id }: { id: string }) {
  const { me, w } = useMe(), t = workFor(me.lang), router = useRouter(), { data: g, status, load } = useData<Data>(`/teams/${id}`), [tab, setTab] = useState<"m" | "t" | "w" | "p">("m"), [q, setQ] = useState(""), [found, setFound] = useState<Found | null>(null), [origin, setOrigin] = useState("");
  useEffect(() => { setOrigin(location.origin); const i = setInterval(() => { if (!document.hidden) void load(); }, 15_000); return () => clearInterval(i); }, [load]);
  useEffect(() => { if (q.trim().length < 2) return setFound(null); const i = setTimeout(async () => { const r = await ask<{ found: Found }>(`/teams/${id}/search?q=${encodeURIComponent(q)}`); if (r.ok) setFound(r.data.found); }, 300); return () => clearTimeout(i); }, [q, id]);
  useEffect(() => { if (status === 401) location.replace(`/login?next=/team/${id}`); }, [status, id]);
  if (!g) return <Page w={w} t={t} title={status > 200 && status !== 401 ? t.gone : ""}>{null}</Page>;
  const post = async (path: string, body: object = {}) => { const r = await ask(`/teams/${id}${path}`, body); if (r.ok) await load(); return r.ok; };
  return <Page w={w} t={t} title={g.name} under={g.here.length ? <span className="on-now">{fill(t.nowIn, g.here.join(", "))}</span> : g.people.map((p) => p.name).join(", ")} actions={<Link href={`/call/${g.room}`} className="button">{g.here.length ? t.joinM : t.startM}<Go /></Link>}>
    <Tabs now={tab} set={setTab} of={[["m", t.meetings], ["t", t.todo, g.tasks.filter((k) => !k.done).length], ["w", t.names], ["p", t.people]]} />
    {tab === "m" && <><label className="search"><Search size={20} aria-hidden="true" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.find} aria-label={t.find} dir="auto" /></label>
      {found ? found.length ? <ul className="hits">{found.map((f, i) => <li key={i}><Link href={`/notes/${f.meeting}`}><small>{f.name}, {day(f.at, me.lang)}{f.title && `, ${f.title}`}</small><p><bdi>{inMine(f.out, me.lang) ?? f.heard}</bdi></p>{inMine(f.out, me.lang) && <p className="orig"><bdi>{f.heard}</bdi></p>}</Link></li>)}</ul> : <p className="empty">{t.nothing}</p>
        : g.meetings.length ? <ul className="rows">{g.meetings.map((m) => <MeetingRow key={m.id} m={m} lang={me.lang} w={w} />)}</ul> : <p className="empty">{t.noMeetings}</p>}</>}
    {tab === "t" && <section className="narrow"><TaskForm lang={me.lang} w={w} people={g.people.map((p) => p.name)} send={async (v) => { await post("/tasks", { ...v, lang: me.lang }); }} />{g.tasks.length ? <ul className="tasks">{g.tasks.map((k) => <TaskRow key={`${k.id}${k.done}`} k={k} lang={me.lang} w={w} changed={() => void load()} />)}</ul> : <p className="empty">{t.noTasks}</p>}</section>}
    {tab === "w" && <section className="narrow"><p className="about">{t.namesT}</p><form className="task-form" onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget, d = new FormData(f); if (await post("/words", { word: d.get("word"), note: d.get("note") })) { f.reset(); (f.elements[0] as HTMLElement).focus(); } }}><input className="line-in" name="word" required maxLength={60} dir="auto" placeholder={t.name1} aria-label={t.name1} /><input className="line-in wide" name="note" maxLength={120} dir="auto" placeholder={t.name2} aria-label={t.name2} /><button className="button small">{t.add}</button></form>
      <ul className="words">{g.words.map((x) => <li key={x.id}><b><bdi>{x.word}</bdi></b><span><bdi>{x.note}</bdi></span><button type="button" aria-label={`${t.removeP} ${x.word}`} onClick={() => void post("/words/delete", { id: x.id })}><X size={19} aria-hidden="true" /></button></li>)}</ul></section>}
    {tab === "p" && <section className="narrow">
      <ul className="words people">{g.people.map((p) => <li key={p.id}><Flag of={findLanguage(p.lang)?.flag ?? "gb"} /><b><bdi>{p.name}</bdi></b><span>{p.owner && <><Crown size={17} aria-hidden="true" />{t.owner}</>}</span>{g.owner && !p.you && <button type="button" aria-label={`${t.removeP} ${p.name}`} title={t.removeP} onClick={() => void post("/remove", { user: p.id })}><X size={19} aria-hidden="true" /></button>}</li>)}</ul>
      <div className="panel"><h2>{t.invite}</h2><p>{t.inviteT}</p><CopyLink link={`${origin}/join/${g.code}`} w={w} />{g.owner && <button type="button" className="quiet" onClick={() => void post("/invite")}>{t.newLink}</button>}</div>
      <div className="panel"><h2>{t.startM}</h2><p>{t.sameLink}</p><CopyLink link={`${origin}/call/${g.room}`} w={w} /></div>
      {g.owner ? <><form className="task-form" onSubmit={(e) => { e.preventDefault(); void post("", { name: new FormData(e.currentTarget).get("name") }); }}><input className="line-in wide" name="name" required maxLength={60} defaultValue={g.name} aria-label={t.groupName} dir="auto" /><button className="button white small">{t.rename}</button></form>
        <Sure label={t.delG} ask={t.delSure} yes={t.sure} cancel={w.cancel} go={async () => { if ((await ask(`/teams/${id}/delete`, {})).ok) router.push("/space"); }} /></>
        : <button type="button" className="quiet red" onClick={async () => { if ((await ask(`/teams/${id}/leave`, {})).ok) router.push("/space"); }}>{t.leaveG}</button>}</section>}
  </Page>;
}
