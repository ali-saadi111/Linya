"use client";
import "@/app/home.css";
import { Keyboard, Mic, PhoneOff, Plus } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import ali from "@/images/ali.jpg";
import maria from "@/images/maria.jpg";
import { demo } from "@/lib/demo";
import { languages } from "@/lib/languages";
import { workFor } from "@/lib/work";
import { wordsFor } from "@/lib/words";
import { Flag, Go } from "./Bits";
import { Wave, Words } from "./Live";
import { Mark } from "./Mark";
import { useMe } from "./MeForm";
import { Edge, still, Strands, Title, useCount, useSeen } from "./Motion";
import { Dial, Made, Meet, NotesDemo, Story } from "./Scenes";
import { Subscribe } from "./Subscribe";

const spoken = [...new Map(languages.map((l) => [l.name.split(" (")[0], l] as const).reverse()).values()].reverse(), lanes = [0, 1, 2, 3].map((k) => spoken.filter((_, i) => i % 4 === k));
const titles = ["ar", "es", "pl", "fr"].map((lang) => ({ lang, text: wordsFor(lang).title }));

export function Home() {
  const { me, w } = useMe(), t = workFor(me.lang);
  return (
    <>
      <div className="purple hero">
        <header className="top"><Mark /><nav><a href="#how">{w.how}</a><a href="#price">{w.price}</a><Link href="/login" className="always">{t.login}</Link><Link href="/start" className="button small extra">{w.try}</Link></nav></header>
        <div className="pitch"><Title text={w.title} others={titles} /><p>{w.lead}</p><Link href="/start" className="button">{w.try}<Go /></Link><small>{w.free}</small></div>
        <Demo />
      </div>
      <Edge color="var(--white)" on="var(--purple)" />
      <main>
        <Story w={w} />
        <Made w={w} />
        <section className="groups"><div><h2>{t.g0}</h2><dl>{[[t.g1, t.g1t], [t.g2, t.g2t], [t.g3, t.g3t]].map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></div>
          <NotesDemo /></section>
        <Edge color="var(--yellow)" />
        <Languages title={w.langs} />
        <Edge color="var(--white)" on="var(--yellow)" />
        <section className="price" id="price"><h2>{w.price}</h2>
          <article className="free"><Dial /><h3>{w.trial}</h3><p>{w.trialT}</p><Link href="/start" className="button">{w.try}<Go /></Link></article>
          <article className="paid"><span className="soon" aria-hidden="true"><span className="dots"><i /><i /><i /></span></span><h3>{w.sub}</h3><Subscribe w={w} /></article></section>
        <section className="qa"><h2>{w.qa}</h2>{[[w.q1, w.a1], [w.q2, w.a2]].map(([q, a]) => <details key={q}><summary>{q}<i aria-hidden="true"><Plus size={22} /></i></summary><p>{a}</p></details>)}</section>
      </main>
      <Edge color="var(--purple)" />
      <footer className="purple foot"><Meet /><h2>{w.title}</h2><Link href="/start" className="button">{w.try}<Go /></Link><div><Mark /><Link href="/privacy">{w.privacy}</Link></div></footer>
    </>
  );
}

/** Every language as a bubble, passing behind and in front of how many there are. Scrolling pushes them along. */
function Languages({ title }: { title: (n: number) => string }) {
  const [ref, seen] = useSeen<HTMLElement>(0.3), n = useCount(spoken.length, seen);
  useEffect(() => {
    if (!seen || still()) return;
    const rows = [...ref.current!.querySelectorAll(".row-of")].flatMap((r) => r.getAnimations()); let raf = 0, y = scrollY, push = 0;
    const tick = () => { push += (Math.min(14, Math.abs(scrollY - y) * 0.35) - push) * 0.09; y = scrollY; for (const a of rows) a.playbackRate = 1 + push; raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); for (const a of rows) a.playbackRate = 1; };
  }, [seen, ref]);
  return <section className="langs" ref={ref} aria-labelledby="langs">
    <h2><span className="sr" id="langs">{title(spoken.length)}</span><span className="count" aria-hidden="true"><b>{n}</b><span>{title(n).replace(/\d/g, "").trim()}</span></span></h2>
    {lanes.map((lane, i) => <div className={`lane l${i}`} key={i} dir="ltr" aria-hidden="true"><div className="row-of">{[0, 1].map((c) => <p key={c}>{lane.map((l) => <span key={l.code} lang={l.code}><Flag of={l.flag} />{l.own.split(/ ?[(（]/)[0]}</span>)}</p>)}</div></div>)}</section>;
}

const heard = 1250; // how long their own words stay large before the translation takes their place
/** The real call screen, playing a short call in English and Chinese between the two people around it. */
function Demo() {
  const [n, setN] = useState(0), loud = useRef({ side: "b", until: 0 }), said = useRef<HTMLParagraphElement>(null), read = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (still()) return;
    const id = setInterval(() => { if (!document.hidden) setN((v) => v + 1); }, 5000); return () => clearInterval(id);
  }, []);
  const line = demo[n % demo.length], before = demo[(n - 1 + demo.length) % demo.length], b = line.side === "b";
  useEffect(() => { loud.current = { side: line.side, until: still() ? 0 : performance.now() + 2900 }; }, [n, line.side]);
  useLayoutEffect(() => { // Mei's sentence is heard first, large and in Chinese; then it steps back and the English takes its place
    if (still() || !b) return;
    const from = read.current!, to = said.current!, big = parseFloat(getComputedStyle(from).fontSize) / parseFloat(getComputedStyle(to).fontSize), at = `translateY(${from.offsetTop - to.offsetTop}px) scale(${big})`;
    const move = to.animate([{ transform: at, color: "#FFD21F" }, { transform: "none", color: "#C9B6F5" }], { duration: 620, delay: heard, easing: "cubic-bezier(.6, 0, .15, 1)", fill: "backwards" });
    const sweep = from.animate([{ clipPath: "inset(-10% 100% -10% 0)" }, { clipPath: "inset(-10% 0 -10% 0)" }], { duration: 700, delay: heard + 260, easing: "cubic-bezier(.6, 0, .15, 1)", fill: "backwards" });
    return () => { move.cancel(); sweep.cancel(); };
  }, [n, b]);
  const level = (side: "a" | "b") => () => { // a voice-like level for the demo
    const t = performance.now(), left = loud.current.until - t;
    if (loud.current.side !== side || left < 0) return 0;
    const v = Math.abs(Math.sin(t / 97) * Math.sin(t / 233)) * (0.45 + 0.4 * Math.sin(t / 61) ** 2); return v * v * 1.6;
  };
  const face = (photo: StaticImageData, name: string, lang: string, on: boolean) => <figure className={on ? "on" : ""}><div><Image src={photo} alt="" fill priority sizes="240px" /></div><figcaption>{name}<span lang={lang}><Flag of={lang === "zh" ? "cn" : "gb"} />{lang === "zh" ? "中文" : "English"}</span></figcaption></figure>;
  return (
    <div className="demo" dir="ltr" lang="en" aria-hidden="true">
      <Strands left={level("b")} right={level("a")} />
      {face(maria, "Mei", "zh", b)}
      <div className="screen">
        <p className={`last ${before.side === "b" ? "theirs" : "mine"}`} key={`l${n}`}>{before.en}</p>
        <p className={`big ${b ? "theirs wait" : "mine"}`} key={n} ref={read}><Words text={line.en} lang="en" /></p>
        <p className={`orig ${b ? "" : "late"}`} lang="zh" key={`o${n}`} ref={said}>{line.zh}</p>
        <Wave theirs={level("b")} mine={level("a")} />
        <div className="keys"><i><Mic /></i><i><Keyboard /></i><i><PhoneOff /></i></div>
      </div>
      {face(ali, "Ali", "en", !b)}
    </div>
  );
}
