"use client";
import { Download, Link2, Pencil, Printer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ask, day, inMine, useData, type Me, type Notes as N, type Task } from "@/lib/api";
import { findLanguage, sameLanguage } from "@/lib/languages";
import { rtl } from "@/lib/words";
import { workFor } from "@/lib/work";
import { Flag, Go } from "./Bits";
import { LanguagePicker } from "./LanguagePicker";
import { useMe } from "./MeForm";
import { CopyLink, Page, Sure, Tabs, TaskRow } from "./Page";

type Line = { n: number; p: number; name: string; lang: string; at: number; heard: string; out: Record<string, string> };
type Data = { id: string; title: string; state: "live" | "writing" | "ready" | "failed"; lang: string; notes: Record<string, N>; started: number; team: { id: string; name: string } | null; room: string | null; share: string | null; edit: boolean; remove: boolean; people: { p: number; name: string; lang: string }[]; lines: Line[]; tasks: Task[] };
export function Notes({ id }: { id: string }) {
  const { me, w } = useMe(), t = workFor(me.lang), router = useRouter(), [code, setCode] = useState<string | null>(null);
  useEffect(() => setCode(new URLSearchParams(location.search).get("s") ?? ""), []);
  if (code === null) return <Page w={w} t={t} title="">{null}</Page>;
  return <Loaded id={id} code={code} me={me} w={w} t={t} go={(p) => router.push(p)} />;
}
function Loaded({ id, code, me, w, t, go }: { id: string; code: string; me: { lang: string }; w: ReturnType<typeof useMe>["w"]; t: ReturnType<typeof workFor>; go: (p: string) => void }) {
  const at = `/meetings/${id}`, q = code ? `?s=${code}` : "", { data: m, status, load } = useData<Data>(at + q), who = useData<Me>("/me"), [tab, setTab] = useState<"n" | "t">("n"), [lang, setLang] = useState(""), [naming, setNaming] = useState(false), [sharing, setSharing] = useState(false), [more, setMore] = useState("");
  const waiting = m?.state === "live" || m?.state === "writing";
  useEffect(() => { if (!waiting) return; const i = setInterval(() => void load(), 2500); return () => clearInterval(i); }, [waiting, load]);
  if (!m) return <Page w={w} t={t} title={status > 200 ? t.gone : ""} actions={status > 200 && !who.data?.user ? <Link className="button" href={`/login?next=/notes/${id}`}>{t.login}</Link> : undefined}>{null}</Page>;
  const has = Object.keys(m.notes), l = lang || has.find((x) => x === me.lang) || has.find((x) => sameLanguage(x, me.lang)) || (m.state === "ready" ? m.lang : me.lang), n = m.notes[l];
  const file = (what: string, as: string) => `/api${at}/file?what=${what}&as=${as}&lang=${l}${code ? `&s=${code}` : ""}`, title = (n?.title && (m.title === m.notes[m.lang]?.title ? n.title : m.title)) || m.title || t.transcript;
  const langs = [...new Set([...has, ...m.people.map((p) => p.lang)])].filter((x, i, a) => a.findIndex((y) => sameLanguage(x, y)) === i);
  return <Page w={w} t={t} print user={who.data ? !!who.data.user : undefined}
    title={naming ? <form className="rename" onSubmit={async (e) => { e.preventDefault(); await ask(at, { title: new FormData(e.currentTarget).get("t") }); setNaming(false); void load(); }}><input name="t" autoFocus required maxLength={120} defaultValue={title} dir="auto" aria-label={t.rename} /><button className="button small">{w.save}</button></form>
      : <><span dir="auto">{title}</span>{m.edit && !waiting && <button type="button" className="pen" aria-label={t.rename} title={t.rename} onClick={() => setNaming(true)}><Pencil size={22} aria-hidden="true" /></button>}</>}
    under={<>{day(m.started, me.lang)} <span className="names">{m.people.map((p) => p.name).join(", ")}</span>{m.team && <> <Link href={`/team/${m.team.id}`}>{m.team.name}</Link></>}</>}
    actions={waiting ? undefined : <>{n && <a className="button" href={file("notes", "docx")}><Download size={20} aria-hidden="true" />{t.getNotes}</a>}<a className="button ghost" href={file("transcript", "docx")}><Download size={20} aria-hidden="true" />{t.getTranscript}</a></>}>
    {waiting ? <div className="writing" role="status"><span className="dots" aria-hidden="true"><i /><i /><i /></span><h2>{m.state === "live" ? t.live : t.writing}</h2>{m.state === "writing" && <p>{t.writingT}</p>}{m.state === "live" && m.room && <Link className="button" href={`/call/${m.room}`}>{t.joinM}<Go /></Link>}</div> : <>
      <div className="notes-bar"><Tabs now={tab} set={setTab} of={[["n", t.notes], ["t", t.transcript]]} />
        <div className="langs-pick">{langs.map((x) => <button key={x} type="button" aria-pressed={sameLanguage(x, l)} title={findLanguage(x)?.own} onClick={async () => { setLang(x); if (!m.notes[x] && m.edit && m.state === "ready") { setMore(x); await ask(`${at}/language`, { lang: x }); await load(); setMore(""); } }}><Flag of={findLanguage(x)?.flag ?? "gb"} /><span lang={x}>{findLanguage(x)?.own}</span></button>)}</div></div>
      {m.state === "failed" && <div className="panel"><p>{t.failed}</p>{m.edit && <button type="button" className="button white" onClick={async () => { await ask(`${at}/retry`, {}); void load(); }}>{t.retry}</button>}</div>}
      {tab === "n" ? n ? <article className="notes" lang={l} dir={rtl(l) ? "rtl" : "ltr"}><div className="main"><h2>{t.summary}</h2><p className="summary">{n.summary}</p>
          {n.decisions.length > 0 && <><h2>{t.decisions}</h2><ul className="decided">{n.decisions.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
          {n.points.length > 0 && <><h2>{t.points}</h2><ul>{n.points.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
          {n.questions.length > 0 && <><h2>{t.questions}</h2><ul>{n.questions.map((x, i) => <li key={i}>{x}</li>)}</ul></>}</div>
        <aside className="panel"><h2>{t.todo}</h2>{m.tasks.length ? <ul className="tasks">{[...m.tasks].sort((a, b) => a.id - b.id).map((k) => <TaskRow key={`${k.id}${k.done}${l}`} k={k} lang={l} w={w} changed={() => void load()} fixed={!m.edit} />)}</ul> : <p>{t.noTasks}</p>}</aside></article>
        : more && <div className="writing" role="status"><span className="dots" aria-hidden="true"><i /><i /><i /></span><h2>{t.writing}</h2></div>
      : <ol className="script" dir={rtl(l) ? "rtl" : "ltr"}>{m.lines.map((x, i) => { const mine = sameLanguage(x.lang, l) ? undefined : inMine(Object.fromEntries(Object.entries(x.out).filter(([k]) => sameLanguage(k, l))), l), s = Math.max(0, Math.round((x.at - m.started) / 1000)); return <li key={x.n} className={x.name === m.lines[i - 1]?.name ? "same" : ""}><b><bdi>{x.name}</bdi></b><time>{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</time><p><bdi>{mine ?? x.heard}</bdi></p>{mine && <p className="orig"><bdi>{x.heard}</bdi></p>}</li>; })}</ol>}
      <footer className="notes-end"><div className="more"><a className="quiet" href={file("notes", "txt")} hidden={!n}><Download size={18} aria-hidden="true" />{t.notes} ({t.text})</a><a className="quiet" href={file("transcript", "txt")}><Download size={18} aria-hidden="true" />{t.transcript} ({t.text})</a><button type="button" className="quiet" onClick={() => window.print()}><Printer size={18} aria-hidden="true" />{t.print}</button>
          {m.edit && !m.share && <button type="button" className="quiet" onClick={async () => { setSharing(true); await ask(`${at}/share`, { on: true }); void load(); }}><Link2 size={18} aria-hidden="true" />{t.share}</button>}
          {m.remove && <Sure label={t.del} ask={t.delSure} yes={t.sure} cancel={w.cancel} go={async () => { if ((await ask(`${at}/delete`, {})).ok) go(m.team ? `/team/${m.team.id}` : "/space"); }} />}</div>
        {m.edit && m.share && <div className="panel share"><h2>{t.share}</h2><p>{t.shareT}</p><CopyLink link={`${location.origin}/notes/${id}?s=${m.share}`} w={w} /><button type="button" className="quiet" onClick={async () => { await ask(`${at}/share`, { on: false }); setSharing(false); void load(); }}>{t.unshare}</button></div>}
        {m.edit && m.state === "ready" && <div className="another"><LanguagePicker value={l} label={t.another} w={w} onChange={async (x) => { setLang(x); if (has.some((h) => sameLanguage(h, x))) return; setTab("n"); setMore(x); await ask(`${at}/language`, { lang: x }); await load(); setMore(""); }} /></div>}
        {who.data && !who.data.user && <p className="account-hint">{t.accountWhy} <Link href={`/login?new&next=/notes/${id}`}>{t.signup}</Link></p>}</footer></>}
  </Page>;
}
