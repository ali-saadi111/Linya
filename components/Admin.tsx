"use client";
import { useState } from "react";
import { ask, day, useData } from "@/lib/api";
import { workFor } from "@/lib/work";
import { useMe } from "./MeForm";
import { CopyLink, Page, Switch } from "./Page";

type Data = { month: { seconds: number; limit: number }; emails: { email: string; made: number }[]; users: { id: string; email: string; name: string; unlimited: boolean; made: number; teams: number; seconds: number }[] };
/** Only for the owner of the site: who uses it, who may use it without a limit, and the waiting list. */
export function Admin() {
  const { w } = useMe(), t = workFor("en"), { data, status, load } = useData<Data>("/admin"), [link, setLink] = useState("");
  if (!data) return <Page w={w} t={t} title={status > 200 ? "Open your owner link first" : ""}>{null}</Page>;
  const hours = (s: number) => `${(s / 3600).toFixed(1)} h`;
  return <Page w={w} t={t} title="Linya for the owner" under={`${hours(data.month.seconds)} of ${hours(data.month.limit)} used this month`}>
    <h2>Accounts</h2><p className="about">Until payments are set up, switch on “No time limit” for people who pay you. Their groups’ meetings are then unlimited too.</p>
    {link && <div className="panel"><p>Send this link to the person. It works once, for 24 hours.</p><CopyLink link={link} w={w} /></div>}
    <ul className="users">{data.users.map((u) => <li key={u.id}><div><b>{u.name}</b><small>{u.email}</small></div><small>{day(u.made, "en")}, {u.teams} groups, {Math.round(u.seconds / 60)} min used</small><Switch on={u.unlimited} label="No time limit" set={async (v) => { await ask("/admin/user", { id: u.id, unlimited: v }); void load(); }} /><button type="button" className="quiet" onClick={async () => { const r = await ask<{ token: string }>("/admin/reset", { id: u.id }); if (r.ok) setLink(`${location.origin}/reset/${r.data.token}`); }}>New password link</button></li>)}</ul>{!data.users.length && <p className="empty">Nobody has an account yet.</p>}
    <h2>Waiting list</h2>{data.emails.length ? <ul className="mails">{data.emails.map((e) => <li key={e.email}>{e.email}<small>{day(e.made, "en")}</small></li>)}</ul> : <p className="empty">No emails yet.</p>}
  </Page>;
}
