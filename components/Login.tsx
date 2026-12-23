"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ask, type Me } from "@/lib/api";
import { memory } from "@/lib/ready";
import { fill, workFor } from "@/lib/work";
import { Go } from "./Bits";
import { LanguagePicker } from "./LanguagePicker";
import { Mark } from "./Mark";
import { useMe } from "./MeForm";

const where = () => { const n = new URLSearchParams(location.search).get("next") ?? ""; return /^\/(?![/\\])/.test(n) ? n : "/space"; };
const Door = ({ children }: { children: React.ReactNode }) => <div className="purple door"><header className="top"><Mark /></header><main>{children}</main></div>;

export function Login({ fresh = false }: { fresh?: boolean }) {
  const { me, setMe, w } = useMe(), t = workFor(me.lang), [isNew, setNew] = useState(fresh), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { if (new URLSearchParams(location.search).has("new")) setNew(true); }, []);
  const say: Record<string, string> = { wrong: t.wrong, taken: t.taken, wait: t.wait, many: t.wait, short: t.short, email: w.badEmail };
  return <Door><h1>{isNew ? t.signup : t.login}</h1>{isNew && <p className="lead">{t.accountWhy}</p>}
    <form className="card" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError("");
      const d = new FormData(e.currentTarget), r = await ask(isNew ? "/signup" : "/login", { email: d.get("email"), password: d.get("password"), ...(isNew ? { name: me.name.trim(), lang: me.lang } : {}) });
      if (!r.ok) { setError(say[r.error] ?? w.noNet); return setBusy(false); }
      if (isNew) memory.write(me); else { const m = await ask<Me>("/me"); if (m.ok && m.data.user) memory.write({ name: m.data.user.name, lang: m.data.user.lang }); }
      location.assign(where());
    }}>
      {isNew && <label className="field"><span>{w.name}</span><div className="box"><input type="text" name="name" required maxLength={40} autoComplete="name" value={me.name} onChange={(e) => setMe({ ...me, name: e.target.value })} /></div></label>}
      <label className="field"><span>{w.email}</span><div className="box"><input type="email" name="email" required maxLength={254} autoComplete="email" dir="ltr" /></div></label>
      <label className="field"><span>{t.password}</span><div className="box"><input type="password" name="password" required minLength={isNew ? 8 : 1} maxLength={200} autoComplete={isNew ? "new-password" : "current-password"} dir="ltr" /></div>{isNew && <small>{t.pwHint}</small>}</label>
      {isNew && <LanguagePicker value={me.lang} onChange={(lang) => setMe({ ...me, lang })} w={w} label={w.speak} />}
      <button className="button" disabled={busy}>{isNew ? t.signup : t.login}<Go busy={busy} /></button>
      {error && <p className="error" role="alert">{error}</p>}
      {!isNew && <p className="note">{t.forgot}</p>}
    </form>
    <p className="swap">{isNew ? t.haveOne : t.newHere} <button type="button" onClick={() => { setNew(!isNew); setError(""); }}>{isNew ? t.login : t.signup}</button></p></Door>;
}

export function Reset({ token }: { token: string }) {
  const { me, w } = useMe(), t = workFor(me.lang), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  return <Door><h1>{t.newPw}</h1><form className="card" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const r = await ask("/reset", { token, password: new FormData(e.currentTarget).get("password") }); if (r.ok) return location.assign("/space"); setBusy(false); setError(r.error === "short" ? t.short : r.error === "gone" ? w.gone : r.error === "wait" ? t.wait : w.noNet); }}>
    <label className="field"><span>{t.newPw}</span><div className="box"><input type="password" name="password" required minLength={8} maxLength={200} autoComplete="new-password" dir="ltr" /></div><small>{t.pwHint}</small></label>
    <button className="button" disabled={busy}>{w.save}<Go busy={busy} /></button>{error && <p className="error" role="alert">{error}</p>}</form></Door>;
}

export function JoinGroup({ code }: { code: string }) {
  const { me, w } = useMe(), t = workFor(me.lang), [g, setG] = useState<{ name: string; host: string; id: string | null } | null | false>(null), [user, setUser] = useState(false);
  useEffect(() => { void Promise.all([ask<{ name: string; host: string; id: string | null }>(`/invite/${code}`), ask<Me>("/me")]).then(([r, m]) => { if (r.ok && r.data.id) return location.replace(`/team/${r.data.id}`); setUser(m.ok && !!m.data.user); setG(r.ok ? r.data : false); }); }, [code]);
  if (g === null) return <Door>{null}</Door>;
  if (!g) return <Door><h1>{t.badInvite}</h1><Link className="button" href="/">{w.start}</Link></Door>;
  const here = `/join/${code}`;
  return <Door><h1>{fill(t.joinG, g.name)}</h1><p className="lead">{fill(t.joinGT, g.host)}</p><div className="card">
    {user ? <button className="button" onClick={async () => { const r = await ask<{ id: string }>(`/invite/${code}`, {}); if (r.ok) location.assign(`/team/${r.data.id}`); else setG(false); }}>{fill(t.joinG, g.name)}<Go /></button>
      : <><Link className="button" href={`/login?new&next=${here}`}>{t.signup}<Go /></Link><Link className="button white" href={`/login?next=${here}`}>{t.login}</Link></>}
    <p className="note">{t.groupsT}</p></div></Door>;
}
