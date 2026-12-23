"use client";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { browserLanguages, findLanguage, languages, popular, searchLanguages, type Language } from "@/lib/languages";
import type { Words } from "@/lib/words";
import { Flag } from "./Bits";

/** Each language by its own name first, because the person choosing may not read English. */
export function LanguagePicker({ value, onChange, w, label }: { value: string; onChange: (code: string) => void; w: Words; label: string }) {
  const id = useId();
  const [phone, setPhone] = useState(false), [open, setOpen] = useState(false), [ready, setReady] = useState(false);
  const [room, setRoom] = useState({ up: false, px: 420 }), [query, setQuery] = useState(""), [at, setAt] = useState(0), [first, setFirst] = useState<Language[]>([]);
  const root = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), sheet = useRef<HTMLDialogElement>(null), search = useRef<HTMLInputElement>(null), scroll = useRef<HTMLDivElement>(null);
  const current = findLanguage(value) ?? findLanguage("en")!, found = useMemo(() => searchLanguages(query), [query]);
  const grouped = !query.trim(), rows = grouped ? [...first, ...languages] : found;

  useEffect(() => {
    const m = matchMedia("(max-width: 640px), (pointer: coarse) and (max-width: 900px)"), f = () => setPhone(m.matches);
    f(); m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  function show() {
    setFirst([...new Set([value, ...browserLanguages(), ...popular])].slice(0, 6).map((c) => findLanguage(c)!).filter(Boolean));
    const box = button.current!.getBoundingClientRect(), below = innerHeight - box.bottom - 24, above = box.top - 24, up = below < 300 && above > below;
    setRoom({ up, px: Math.max(240, Math.min(440, up ? above : below)) });
    setQuery(""); setAt(0); setReady(true); setOpen(true);
  }
  function hide(refocus = true) { setOpen(false); if (refocus) button.current?.focus({ preventScroll: true }); }
  function choose(l?: Language) { if (l) { onChange(l.code); hide(); } }
  useEffect(() => {
    if (!open) { if (sheet.current?.open) sheet.current.close(); return; }
    scroll.current?.scrollTo({ top: 0 });
    if (phone) { if (!sheet.current?.open) sheet.current?.showModal(); return; } // the keyboard stays down until they tap the search box
    search.current?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) hide(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, phone]);
  const move = (to: number) => { const n = Math.max(0, Math.min(rows.length - 1, to)); setAt(n); scroll.current?.querySelector(`[data-n="${n}"]`)?.scrollIntoView({ block: "nearest" }); };
  const keys = (e: React.KeyboardEvent) => {
    const go: Record<string, () => void> = { ArrowDown: () => move(at + 1), ArrowUp: () => move(at - 1), Enter: () => choose(rows[at]), Escape: () => hide() };
    if (go[e.key]) { e.preventDefault(); go[e.key](); } else if (e.key === "Tab" && !phone) hide(false);
  };
  const row = (l: Language, n: number, key = l.code) => (
    <div key={key} id={`${id}-${n}`} data-n={n} role="option" aria-selected={l.code === value} data-at={n === at || undefined} onPointerMove={(e) => { if (e.pointerType === "mouse") setAt(n); }} onClick={() => choose(l)}>
      <Flag of={l.flag} /><span><b dir="auto" lang={l.code}>{l.own}</b>{l.own !== l.name && <small dir="ltr" lang="en">{l.name}</small>}</span>{l.code === value && <Check size={22} aria-hidden="true" />}
    </div>
  );
  const list = <>
    <div className="find"><Search size={20} aria-hidden="true" />
      <input ref={search} type="text" role="combobox" aria-label={w.search} aria-expanded={open} aria-controls={`${id}-list`} aria-activedescendant={rows[at] ? `${id}-${at}` : undefined} placeholder={w.search} autoComplete="off" autoCorrect="off" spellCheck={false} value={query} onChange={(e) => { setQuery(e.target.value); setAt(0); scroll.current?.scrollTo({ top: 0 }); }} onKeyDown={keys} />
      {query && <button type="button" aria-label={w.clear} onClick={() => { setQuery(""); setAt(0); search.current?.focus(); }}><X size={18} aria-hidden="true" /></button>}</div>
    <div ref={scroll} className="options" id={`${id}-list`} role="listbox" aria-label={label} tabIndex={-1}>
      {grouped ? <><div role="group" aria-label={w.suggested}><h3>{w.suggested}</h3>{first.map((l, i) => row(l, i, `s-${l.code}`))}</div><div role="group" aria-label={w.all}><h3>{w.all}</h3>{languages.map((l, i) => row(l, i + first.length))}</div></> : rows.map((l, i) => row(l, i))}
      {!rows.length && <p>{w.none}</p>}
    </div>
  </>;
  return (
    <div className="picker field" ref={root}><span aria-hidden="true">{label}</span>
      <button ref={button} type="button" className="box choose" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${current.own}`} onClick={() => (open ? hide() : show())} onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); show(); } }}>
        <Flag of={current.flag} /><b dir="auto" lang={current.code}>{current.own}</b><ChevronDown size={22} aria-hidden="true" /></button>
      {ready && (phone
        ? <dialog ref={sheet} className="sheet" aria-label={label} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === sheet.current) hide(); }}><div><header><h2>{label}</h2><button type="button" aria-label={w.close} onClick={() => hide()}><X size={22} aria-hidden="true" /></button></header>{list}</div></dialog>
        : <div className="pop" data-open={open || undefined} data-up={room.up || undefined} style={{ maxHeight: room.px }} inert={!open}>{list}</div>)}
    </div>
  );
}
