"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ask, type Me } from "@/lib/api";
import { workFor } from "@/lib/work";
import { Mark } from "./Mark";
import { MeForm, useMe } from "./MeForm";
import { Switch } from "./Page";
import { Subscribe } from "./Subscribe";
import Link from "next/link";

const remembered = { read() { try { return localStorage.getItem("linya.save") === "1"; } catch { return false; } }, write(v: boolean) { try { localStorage.setItem("linya.save", v ? "1" : "0"); } catch {} } };
export function Start() {
  const { me, setMe, w } = useMe(), t = workFor(me.lang), router = useRouter(), [who, setWho] = useState<Me | null>(null), [out, setOut] = useState(false), [save, setSave] = useState(false), [group, setGroup] = useState("");
  useEffect(() => { setSave(remembered.read()); void ask<Me>("/me").then((r) => { if (r.ok) { setWho(r.data); setOut(r.data.left !== null && r.data.left <= 0); } }); }, []);
  const teams = who?.teams ?? [], room = teams.find((x) => x.id === group)?.room;
  async function start() {
    if (room) return router.push(`/call/${room}`);
    remembered.write(save);
    const r = await ask<{ id: string }>("/rooms", { name: me.name.trim(), save });
    if (!r.ok) { if (r.status === 402) setOut(true); throw r.status === 429 ? "many" : "noNet"; }
    router.push(`/call/${r.data.id}`);
  }
  return <div className="purple door"><header className="top"><Mark /><nav><Link href={who?.user ? "/space" : "/login"} className="always">{who?.user ? t.space : t.login}</Link></nav></header><main>
    {out ? <><h1>{w.outT}</h1><div className="card out"><Subscribe w={w} /></div></>
      : <><h1>{w.start}</h1><p className="lead">{w.s1t}</p><MeForm me={me} setMe={setMe} w={w} label={room ? t.startM : w.start} busyLabel={w.starting} note={w.free} go={start}>
        {teams.length > 0 && <fieldset className="field chips"><legend>{t.forWhom}</legend><div>{[{ id: "", name: t.justCall }, ...teams].map((x) => <button key={x.id} type="button" aria-pressed={group === x.id} onClick={() => setGroup(x.id)}><bdi>{x.name}</bdi></button>)}</div></fieldset>}
        {room ? null : <Switch on={save} set={setSave} label={t.saveIt} more={t.saveItT} />}</MeForm></>}
  </main></div>;
}
