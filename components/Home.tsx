"use client";
import { Check, Keyboard, Link2, Mic, PhoneOff, Plus } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import ali from "@/images/ali.jpg";
import maria from "@/images/maria.jpg";
import { demo } from "@/lib/demo";
import { languages } from "@/lib/languages";
import { workFor } from "@/lib/work";
import { wordsFor } from "@/lib/words";
import { Flag, Go, WhatsApp } from "./Bits";
import { Wave, Words } from "./Live";
import { Mark } from "./Mark";
import { useMe } from "./MeForm";
import { Subscribe } from "./Subscribe";

const demoTasks: [string, string, boolean][] = [["Mei", "Book the hotel", true], ["Ali", "Send everyone the tickets", false], ["Sara", "Ask the client for the address", false]];
const spoken = [...new Map(languages.map((l) => [l.name.split(" (")[0], l] as const).reverse()).values()].reverse(), halfway = Math.ceil(spoken.length / 2), en = wordsFor("en");

export function Home() {
  const { me, w } = useMe(), t = workFor(me.lang);
  return (
    <>
      <div className="purple hero">
        <header className="top"><Mark /><nav><a href="#how">{w.how}</a><a href="#price">{w.price}</a><Link href="/login" className="always">{t.login}</Link><Link href="/start" className="button small extra">{w.try}</Link></nav></header>
        <div className="pitch"><h1>{w.title}</h1><p>{w.lead}</p><Link href="/start" className="button">{w.try}<Go /></Link><small>{w.free}</small></div>
        <Demo />
      </div>
      <main>
        <section className="how" id="how"><h2>{w.how}</h2>
          <ol>
            <li><div className="scene s1" dir="ltr" lang="en" aria-hidden="true"><p><Flag of="gb" /><b>English</b></p><p><Flag of="cn" /><b lang="zh">中文</b></p></div><h3>1. {w.s1}</h3><p>{w.s1t}</p></li>
            <li><div className="scene s2" dir="ltr" lang="en" aria-hidden="true"><i><WhatsApp /></i><p>{en.invite("Ali")}<b><Link2 size={18} />linya/call</b></p></div><h3>2. {w.s2}</h3><p>{w.s2t}</p></li>
            <li><div className="scene s3" dir="ltr" lang="en" aria-hidden="true"><p>{demo[0].en}<small lang="zh">{demo[0].zh}</small></p><p>{demo[1].en}<small lang="zh">{demo[1].zh}</small></p></div><h3>3. {w.s3}</h3><p>{w.s3t}</p></li>
          </ol></section>
        <section className="made"><h2>{w.f0}</h2><dl>{[[w.f1, w.f1t], [w.f2, w.f2t], [w.f3, w.f3t]].map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></section>
        <section className="groups"><div><h2>{t.g0}</h2><dl>{[[t.g1, t.g1t], [t.g2, t.g2t], [t.g3, t.g3t]].map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></div>
          <div className="sheet-demo" dir="ltr" lang="en" aria-hidden="true"><header><b>Trip to Shanghai</b><span><Flag of="gb" /><Flag of="cn" /></span></header><h3>Decisions</h3><p>We fly on Friday and stay four nights.</p><p className="orig" lang="zh">我们周五出发，住四晚。</p><h3>To do</h3><ul>{demoTasks.map(([who, what, done]) => <li key={what} className={done ? "done" : ""}><i>{done && <Check size={17} strokeWidth={3} />}</i><span>{what}</span><b>{who}</b></li>)}</ul></div></section>
        <section className="langs"><h2>{w.langs(spoken.length)}</h2>
          {[spoken.slice(0, halfway), spoken.slice(halfway)].map((row, r) => <div className="row-of" key={r} dir="ltr" aria-hidden="true">{[0, 1].map((c) => <p key={c}>{row.map((l) => <span key={l.code} lang={l.code}><Flag of={l.flag} />{l.own.split(/ ?[(（]/)[0]}</span>)}</p>)}</div>)}</section>
        <section className="price" id="price"><h2>{w.price}</h2>
          <article className="free"><h3>{w.trial}</h3><p>{w.trialT}</p><Link href="/start" className="button">{w.try}<Go /></Link></article>
          <article className="paid"><h3>{w.sub}</h3><Subscribe w={w} /></article></section>
        <section className="qa"><h2>{w.qa}</h2>{[[w.q1, w.a1], [w.q2, w.a2]].map(([q, a]) => <details key={q}><summary>{q}<i aria-hidden="true"><Plus size={22} /></i></summary><p>{a}</p></details>)}</section>
      </main>
      <footer className="purple foot"><h2>{w.title}</h2><Link href="/start" className="button">{w.try}<Go /></Link><div><Mark /><Link href="/privacy">{w.privacy}</Link></div></footer>
    </>
  );
}

/** The real call screen, playing a short call in English and Chinese between the two people around it. */
function Demo() {
  const [n, setN] = useState(1), loud = useRef({ a: 0, b: 0, until: 0 });
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => { if (!document.hidden) setN((v) => v + 1); }, 4200); return () => clearInterval(id);
  }, []);
  const line = demo[n % demo.length], before = demo[(n - 1 + demo.length) % demo.length], b = line.side === "b";
  useEffect(() => { loud.current.until = performance.now() + 2300; }, [n]);
  const level = (side: "a" | "b") => () => { // a voice-like level for the demo
    const t = performance.now(), left = loud.current.until - t;
    if (line.side !== side || left < 0) return 0;
    const v = Math.abs(Math.sin(t / 97) * Math.sin(t / 233)) * (0.45 + 0.4 * Math.sin(t / 61) ** 2); return v * v * 1.6;
  };
  const face = (photo: StaticImageData, name: string, lang: string, on: boolean) => <figure className={on ? "on" : ""}><div><Image src={photo} alt="" fill priority sizes="220px" /></div><figcaption>{name}<span lang={lang}><Flag of={lang === "zh" ? "cn" : "gb"} />{lang === "zh" ? "中文" : "English"}</span></figcaption></figure>;
  return (
    <div className="demo" dir="ltr" lang="en" aria-hidden="true">
      {face(maria, "Mei", "zh", b)}
      <div className="screen">
        <p className={before.side === "b" ? "theirs" : "mine"}>{before.en}</p>
        <p className={`big ${b ? "theirs" : "mine"}`} key={n}><Words text={line.en} lang="en" /></p>
        <p className="orig" lang="zh" key={`o${n}`}>{line.zh}</p>
        <Wave theirs={level("b")} mine={level("a")} />
        <div className="keys"><i><Mic /></i><i><Keyboard /></i><i><PhoneOff /></i></div>
      </div>
      {face(ali, "Ali", "en", !b)}
    </div>
  );
}
