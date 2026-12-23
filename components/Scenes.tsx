"use client";
import { Check, Link2, MousePointer2 } from "lucide-react";
import Image from "next/image";
import ali from "@/images/ali.jpg";
import maria from "@/images/maria.jpg";
import { demo } from "@/lib/demo";
import { languages } from "@/lib/languages";
import { site } from "@/lib/site";
import { wordsFor, type Words } from "@/lib/words";
import { Flag, WhatsApp } from "./Bits";
import { useBeats, useScrub, useSeen, vars } from "./Motion";

const own = (code: string) => { const l = languages.find((x) => x.code === code)!; return [l.flag, l.own.split(/ ?[(（]/)[0], code]; };
const rolls = { a: ["es", "ja", "ar", "pl", "fr", "zh-Hans"].map(own), b: ["hi", "de", "ko", "tr", "it", "en"].map(own) };
const Roll = ({ of }: { of: string[][] }) => <div className="roll"><div>{of.map(([flag, name, code]) => <p key={code} lang={code}><Flag of={flag} />{name}</p>)}</div></div>;

/** How it works: the two bubbles of the logo choose a language, send a link, and meet. */
export function Story({ w }: { w: Words }) {
  const [ref, step] = useScrub<HTMLElement>(3), steps = [[w.s1, w.s1t], [w.s2, w.s2t], [w.s3, w.s3t]];
  return (
    <section className="how" id="how" ref={ref}><div className="pin">
      <div className="steps"><h2>{w.how}</h2>
        <ol>{steps.map(([name, text], i) => <li key={name} data-on={step === i} style={vars({ "--i": i })}><h3>{i + 1}. {name}</h3><p>{text}</p></li>)}</ol></div>
      <div className="stage" data-step={step} dir="ltr" lang="en" aria-hidden="true">
        <div className="bub a"><Roll of={rolls.a} /><div className="face"><Image src={maria} alt="" fill loading="eager" sizes="240px" /></div><p className="talks">{demo[0].en}<small lang="zh">{demo[0].zh}</small></p></div>
        <div className="bub b"><Roll of={rolls.b} /><div className="face"><Image src={ali} alt="" fill loading="eager" sizes="240px" /></div><p className="talks">{demo[1].en}<small lang="zh">{demo[1].zh}</small></p></div>
        <div className="post"><i><WhatsApp /></i><p>{wordsFor("en").invite("Ali")}<b><Link2 size={18} />linya/call</b></p></div>
        <span className="packet"><i><Link2 size={26} /></i></span>
      </div>
    </div></section>
  );
}

const wholeBeats = [1700, 1900, 1100, 4600] as const;
/** Word for word is wrong; the meaning is right. */
function Whole() {
  const [ref, seen] = useSeen<HTMLDivElement>(), beat = useBeats(seen, wholeBeats);
  return <div className="show whole" ref={ref} data-beat={beat} dir="ltr" lang="en" aria-hidden="true">
    <p className="said-in"><Flag of="gb" /><span>I’m over the moon!</span></p>
    <p className="literal" lang="fr">{"Je suis au-dessus de la lune".split(" ").map((x, i) => <span key={i} style={vars({ "--i": i })}>{x} </span>)}</p>
    <p className="meant" lang="fr"><Flag of="fr" /><span>Je suis aux anges !</span></p>
  </div>;
}

const dialects = [["lb", "Lebanese", "هلّق"], ["sy", "Syrian", "هلأ"], ["eg", "Egyptian", "دلوقتي"], ["sa", "Gulf", "الحين"], ["iq", "Iraqi", "هسّه"], ["ma", "Moroccan", "دابا"]], dialectBeats = dialects.map(() => 1500);
/** One word, "now", in six kinds of Arabic. */
function Dialects() {
  const [ref, seen] = useSeen<HTMLDivElement>(), beat = useBeats(seen, dialectBeats);
  return <div className="show dialects" ref={ref} dir="ltr" lang="en" aria-hidden="true"><p className="now-is">now</p>
    <ul style={vars({ "--at": beat })}>{dialects.map(([flag, name, word], i) => <li key={flag} data-on={i === beat}><Flag of={flag} /><span>{name}</span><b lang="ar" dir="rtl">{word}</b></li>)}</ul></div>;
}

const fixBeats = [1500, 1000, 1300, 3800] as const;
/** Tap the wrong word, and the translation follows. */
function Fix() {
  const [ref, seen] = useSeen<HTMLDivElement>(), beat = useBeats(seen, fixBeats);
  return <div className="show fix" ref={ref} data-beat={beat} dir="ltr" lang="en" aria-hidden="true">
    <p className="mine-is">See you on <span className="flip"><span>Tuesday</span><span>Thursday</span></span><MousePointer2 className="hand" size={34} /></p>
    <p className="theirs-is" lang="zh"><Flag of="cn" /><span className="flip"><span>周二</span><span>周四</span></span>见！</p>
  </div>;
}

export function Made({ w }: { w: Words }) {
  return <section className="made"><h2>{w.f0}</h2><div className="bento">
    <article><Whole /><h3>{w.f1}</h3><p>{w.f1t}</p></article>
    <article className="tall"><Dialects /><h3>{w.f2}</h3><p>{w.f2t}</p></article>
    <article><Fix /><h3>{w.f3}</h3><p>{w.f3t}</p></article>
  </div></section>;
}

const tasks: [string, string, boolean][] = [["Mei", "Book the hotel", true], ["Ali", "Send everyone the tickets", false], ["Sara", "Ask the client for the address", false]];
const pieces = [["cn", "zh", "我们周五出发"], ["gb", "en", "I’ll send the tickets"], ["lb", "ar", "وين العنوان؟"], ["pl", "pl", "Cztery noce"]], noteBeats = [1500, 750, 900, 1300, 0] as const;
/** What everyone said flies together and becomes the notes. */
export function NotesDemo() {
  const [ref, seen] = useSeen<HTMLDivElement>(0.45), beat = useBeats(seen, noteBeats, true);
  return <div className="sheet-demo" ref={ref} data-beat={beat} data-seen={seen || beat > 0} dir="ltr" lang="en" aria-hidden="true">
    {pieces.map(([flag, lang, text], i) => <p className={`piece p${i}`} key={lang} lang={lang} style={vars({ "--i": i })}><Flag of={flag} /><bdi>{text}</bdi></p>)}
    <header><b>Trip to Shanghai</b><span><Flag of="gb" /><Flag of="cn" /></span></header>
    <div className="decided-is"><h3>Decisions</h3><p>We fly on Friday and stay four nights.</p><p className="orig" lang="zh">我们周五出发，住四晚。</p></div>
    <div className="todo-is"><h3>To do</h3><ul>{tasks.map(([who, what, done], i) => <li key={what} className={done ? "done" : ""} style={vars({ "--i": i })}><i>{done && <Check size={17} strokeWidth={3} />}</i><span><span>{what}</span></span><b>{who}</b></li>)}</ul></div>
  </div>;
}

/** The free minutes, as a dial that winds itself up. */
export function Dial() {
  const [ref, seen] = useSeen<HTMLDivElement>(0.6);
  return <div className="dial" ref={ref} data-seen={seen} aria-hidden="true"><svg viewBox="0 0 120 120">{Array.from({ length: 60 }, (_, i) => <line key={i} x1="60" y1="5" x2="60" y2={i % 5 ? 12 : 17} transform={`rotate(${i * 6} 60 60)`} className={i <= site.trialMinutes * 5 ? "full" : ""} style={vars({ "--i": i })} />)}</svg><b>{site.trialMinutes}</b></div>;
}

/** The two people inside the two bubbles of the logo. They come together as the page ends. */
export const Meet = () => <div className="meet" dir="ltr" aria-hidden="true"><div><Image src={maria} alt="" fill sizes="340px" /></div><div><Image src={ali} alt="" fill sizes="340px" /></div></div>;
