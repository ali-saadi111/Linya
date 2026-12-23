"use client";
import { User } from "lucide-react";
import { useEffect, useState } from "react";
import { browserLanguages } from "@/lib/languages";
import { keep, memory, openMic, type MicProblem, type Mine } from "@/lib/ready";
import { rtl, uiLang, wordsFor, type Words } from "@/lib/words";
import { Badge, Go } from "./Bits";
import { LanguagePicker } from "./LanguagePicker";

/** Who is on this side: remembered in this browser, and the first guess comes from its language. */
export function useMe(name = "") {
  const [me, setMe] = useState<Mine>({ name, lang: "en" });
  useEffect(() => { const m = memory.read(); setMe({ name: m.name || name, lang: m.lang || browserLanguages()[0] || "en" }); }, [name]);
  useEffect(() => { document.documentElement.lang = uiLang(me.lang); document.documentElement.dir = uiLang(me.lang) === "ar" && rtl(me.lang) ? "rtl" : "ltr"; }, [me.lang]);
  return { me, setMe, w: wordsFor(me.lang) };
}

type Props = { me: Mine; setMe: (m: Mine) => void; w: Words; label: string; busyLabel: string; note: string; go: () => Promise<void>; children?: React.ReactNode };
/** Two questions and one button. */
export function MeForm({ me, setMe, w, label, busyLabel, note, go, children }: Props) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  return (
    <form className="card me" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError("");
      const clean = { ...me, name: me.name.trim() };
      memory.write(clean); setMe(clean);
      try { keep(await openMic()); await go(); } catch (x) { setError(typeof x === "string" ? w[x as MicProblem | "noNet" | "many"] ?? w.noNet : w.noNet); setBusy(false); }
    }}>
      <label className="field"><span>{w.name}</span><div className="box"><Badge>{me.name.trim() ? [...me.name.trim()][0].toUpperCase() : <User size={20} />}</Badge><input type="text" required maxLength={40} autoComplete="given-name" value={me.name} onChange={(e) => setMe({ ...me, name: e.target.value })} /></div></label>
      <LanguagePicker value={me.lang} onChange={(lang) => setMe({ ...me, lang })} w={w} label={w.speak} />
      {children}
      <button className="button" disabled={busy}>{busy ? busyLabel : label}<Go busy={busy} /></button>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="note">{note}</p>
    </form>
  );
}
