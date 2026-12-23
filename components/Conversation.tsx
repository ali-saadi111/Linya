"use client";
import { ArrowDown, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Line, Person } from "@/lib/call";
import type { Words as Text } from "@/lib/words";
import { Words } from "./Live";

const size = (t: string) => (t.length < 60 ? "xl" : t.length < 130 ? "l" : "m");
type Props = { lines: Line[]; you: number; people: Person[]; talking: number[]; w: Text; myLang: string; empty: string; fix: (id: number, text: string) => void };

/** The call, written out as it happens. The newest thing they said is the biggest thing on the screen. */
export function Conversation({ lines, you, people, talking, w, myLang, empty, fix }: Props) {
  const box = useRef<HTMLDivElement>(null), inner = useRef<HTMLOListElement>(null), [follow, setFollow] = useState(true), [open, setOpen] = useState<number | null>(null);
  const following = useRef(true); following.current = follow;
  useEffect(() => { // words change size as they get older, so keep to the bottom while that happens
    const down = () => { if (following.current && box.current) box.current.scrollTop = box.current.scrollHeight; };
    const o = new ResizeObserver(down); o.observe(inner.current!); o.observe(box.current!); return () => o.disconnect();
  }, []);
  useEffect(() => { if (follow && box.current) box.current.scrollTop = box.current.scrollHeight; }, [follow]);
  const theirs = lines.filter((l) => l.p !== you), now = theirs.at(-1), speaking = people.filter((x) => talking.includes(x.p) && !theirs.some((l) => l.p === x.p && !l.final)), mineLast = lines.filter((l) => l.p === you && l.final && l.heard).at(-1)?.id, from = lines.findIndex((l) => l === now);
  return (
    <div className="talk">
      <div className={`talk-scroll ${follow ? "" : "reading"}`} ref={box} tabIndex={0} onScroll={(e) => { const b = e.currentTarget; setFollow(b.scrollHeight - b.scrollTop - b.clientHeight < 90); }}>
        <ol ref={inner} aria-live="polite">
          {!lines.length && <li className="hello">{empty}</li>}
          {lines.map((l, i) => {
            const mine = l.p === you, shown = open === l.id, big = l === now, age = big || i > from ? "" : i > from - 3 ? "old" : "older";
            const name = l.p !== lines[i - 1]?.p && <span className="who">{mine ? w.you : l.name}</span>;
            const out = l.failed && !l.out ? w.failed : l.out || l.heard || "";
            return <li key={l.id} className={`line ${mine ? "mine" : "theirs"} ${big ? `now ${size(out)}` : ""} ${age} ${l.final ? "" : "draft"} ${l.failed ? "failed" : ""}`}>{name}
              {mine ? shown
                ? <form className="edit" onSubmit={(e) => { e.preventDefault(); const t = String(new FormData(e.currentTarget).get("t")).trim(); setOpen(null); if (t && t !== l.heard) fix(l.id, t); }}>
                    <textarea name="t" autoFocus defaultValue={l.heard} dir="auto" lang={myLang} rows={2} aria-label={w.fix} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form!.requestSubmit(); } if (e.key === "Escape") setOpen(null); }} />
                    <div><button type="button" onClick={() => setOpen(null)}>{w.cancel}</button><button className="ok">{w.save}</button></div></form>
                : <button type="button" className="said" disabled={!l.final || !l.heard} title={w.fix} onClick={() => setOpen(l.id)}><Words text={l.heard || "…"} lang={myLang} />{l.id === mineLast && <Pencil size={18} aria-hidden="true" />}</button>
              : <><button type="button" className="said" disabled={big || !l.heard || l.heard === l.out} aria-expanded={shown} onClick={() => setOpen(shown ? null : l.id)}>{out ? <Words text={out} lang={l.out ? myLang : undefined} /> : <Dots />}</button>
                  {(big || shown) && l.out && l.heard && l.heard !== l.out && <p className="orig" dir="auto">{l.heard}</p>}</>}
            </li>;
          })}
          {speaking.map((x) => <li key={`p${x.p}`} className="line theirs" aria-label={w.speaking(x.name)}>{people.length > 1 && x.p !== lines.at(-1)?.p && <span className="who">{x.name}</span>}<Dots /></li>)}
        </ol>
      </div>
      {!follow && <button type="button" className="newest" onClick={() => setFollow(true)}><ArrowDown size={18} aria-hidden="true" />{w.latest}</button>}
    </div>
  );
}
const Dots = () => <span className="dots" aria-hidden="true"><i /><i /><i /></span>;
