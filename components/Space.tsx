"use client";
import { LogOut, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ask, useData, type Brief, type Me, type Task } from "@/lib/api";
import { memory } from "@/lib/ready";
import { fill, workFor } from "@/lib/work";
import { Go } from "./Bits";
import { LanguagePicker } from "./LanguagePicker";
import { useMe } from "./MeForm";
import { MeetingRow, Page, TaskRow } from "./Page";

type Group = { id: string; name: string; people: number; room: string; open: number; here: string[] };
export function Space() {
  const { me, setMe, w } = useMe(), t = workFor(me.lang), router = useRouter(), who = useData<Me>("/me"), { data, load } = useData<{ teams: Group[]; meetings: Brief[]; tasks: Task[] }>("/space"), [making, setMaking] = useState(false), [said, setSaid] = useState("");
  const user = who.data?.user;
  if (!who.data || !data) return <Page w={w} t={t} title={t.space}>{null}</Page>;
  return <Page w={w} t={t} user={!!user} title={user ? fill(t.hi, user.name) : t.space}>
    {!user && <section className="panel ask"><h2>{t.signup}</h2><p>{t.accountWhy}</p><div><Link className="button" href="/login?new">{t.signup}<Go /></Link><Link className="button white" href="/login">{t.login}</Link></div></section>}
    <div className="split"><section><h2>{t.meetings}</h2>
      {data.meetings.length ? <ul className="rows">{data.meetings.map((m) => <MeetingRow key={m.id} m={m} lang={me.lang} w={w} />)}</ul> : <p className="empty">{t.noMeetings}</p>}</section>
    {user && <aside>
      <section><div className="h"><h2>{t.groups}</h2>{!making && <button type="button" className="quiet" onClick={() => setMaking(true)}><Plus size={19} aria-hidden="true" />{t.newGroup}</button>}</div>
        {making && <form className="task-form" onSubmit={async (e) => { e.preventDefault(); const r = await ask<{ id: string }>("/teams", { name: new FormData(e.currentTarget).get("name") }); if (r.ok) router.push(`/team/${r.data.id}`); }}><input className="line-in wide" name="name" required maxLength={60} autoFocus dir="auto" placeholder={t.groupName} aria-label={t.groupName} /><button className="button small">{t.create}</button><button type="button" className="quiet" onClick={() => setMaking(false)}>{w.cancel}</button></form>}
        {data.teams.length ? <ul className="rows">{data.teams.map((g) => <li key={g.id}><Link href={`/team/${g.id}`} className="meeting"><i aria-hidden="true">{[...g.name][0].toUpperCase()}</i><span><b><bdi>{g.name}</bdi></b><small><Users size={15} aria-hidden="true" />{g.people}</small></span>{g.here.length > 0 && <em className="on">{t.nowIn.split(":")[0]}</em>}</Link></li>)}</ul> : !making && <p className="empty">{t.groupsT}</p>}</section>
      <section><h2>{t.todo}</h2>{data.tasks.length ? <ul className="tasks">{data.tasks.map((k) => <TaskRow key={k.id} k={k} lang={me.lang} w={w} changed={() => void load()} />)}</ul> : <p className="empty">{t.noTasks}</p>}</section>
    </aside>}</div>
    {user && <details className="account"><summary>{t.account}<i aria-hidden="true"><Plus size={22} /></i></summary><div className="split">
      <form className="stack" onSubmit={async (e) => { e.preventDefault(); const name = String(new FormData(e.currentTarget).get("name")); const r = await ask("/account", { name, lang: me.lang }); if (r.ok) { memory.write({ name, lang: me.lang }); setSaid("a"); void who.load(); } }}>
        <p>{user.email}</p><label className="field"><span>{w.name}</span><div className="box"><input type="text" name="name" required maxLength={40} defaultValue={user.name} /></div></label>
        <LanguagePicker value={me.lang} onChange={(lang) => setMe({ ...me, lang })} w={w} label={w.speak} /><button className="button white">{said === "a" ? t.saved : w.save}</button>
        <button type="button" className="quiet" onClick={async () => { await ask("/logout", {}); location.assign("/"); }}><LogOut size={18} aria-hidden="true" />{t.logout}</button></form>
      <div className="stack"><form className="stack" onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget, d = new FormData(f), r = await ask("/account/password", { old: d.get("old"), password: d.get("new") }); setSaid(r.ok ? "p" : r.error === "wrong" ? t.wrong : r.error === "wait" ? t.wait : t.short); if (r.ok) f.reset(); }}>
        <label className="field"><span>{t.oldPw}</span><div className="box"><input type="password" name="old" required autoComplete="current-password" dir="ltr" /></div></label><label className="field"><span>{t.newPw}</span><div className="box"><input type="password" name="new" required minLength={8} autoComplete="new-password" dir="ltr" /></div></label>
        <button className="button white">{said === "p" ? t.saved : w.save}</button>{said.length > 1 && <p className="error" role="alert">{said}</p>}</form>
        <Gone t={t} w={w} /></div></div></details>}
  </Page>;
}
function Gone({ t, w }: { t: ReturnType<typeof workFor>; w: ReturnType<typeof useMe>["w"] }) {
  const [on, setOn] = useState(false), [bad, setBad] = useState(false);
  if (!on) return <button type="button" className="quiet red" onClick={() => setOn(true)}>{t.delAcc}</button>;
  return <form className="stack sure" onSubmit={async (e) => { e.preventDefault(); const r = await ask("/account/delete", { password: new FormData(e.currentTarget).get("p") }); if (r.ok) location.assign("/"); else setBad(true); }}><p>{t.delAccT}</p><label className="field"><span>{t.password}</span><div className="box"><input type="password" name="p" required autoComplete="current-password" dir="ltr" /></div></label>{bad && <p className="error" role="alert">{t.wrong}</p>}<button className="button red">{t.delAcc}</button><button type="button" className="button white" onClick={() => setOn(false)}>{w.cancel}</button></form>;
}
