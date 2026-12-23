"use client";
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

/** The moving parts the landing page shares. Without JavaScript, or with reduced motion, everything rests in its final state. */
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const vars = (v: Record<`--${string}`, string | number>) => v as CSSProperties;

/** True while enough of the element is on the screen. */
export function useSeen<T extends HTMLElement>(share = 0.35): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null), [seen, setSeen] = useState(false);
  useEffect(() => {
    const eye = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: share });
    eye.observe(ref.current!); return () => eye.disconnect();
  }, [share]);
  return [ref, seen];
}

/** Walks through a scene, one beat after another, while it can be seen. The last beat is the finished picture. */
export function useBeats(seen: boolean, times: readonly number[], once = false) {
  const last = times.length - 1, [beat, setBeat] = useState(last), started = useRef(false);
  useEffect(() => { if (!still()) setBeat(0); }, []);
  useEffect(() => {
    if (!seen || still()) return;
    if (!started.current) { started.current = true; setBeat(0); }
    if (once && beat === last) return;
    const id = setTimeout(() => setBeat((b) => (b + 1) % times.length), times[beat]);
    return () => clearTimeout(id);
  }, [seen, beat, times, once, last]);
  return beat;
}

/** How far a tall section has been scrolled: `--p` from 0 to 1 on the element, and which of its steps that is. */
export function useScrub<T extends HTMLElement>(steps: number): [RefObject<T | null>, number] {
  const ref = useRef<T>(null), [step, setStep] = useState(0);
  useEffect(() => {
    const el = ref.current!; let raf = 0;
    const read = () => {
      raf = 0;
      const box = el.getBoundingClientRect(), way = box.height - innerHeight, p = way > 0 ? Math.min(1, Math.max(0, -box.top / way)) : 1;
      el.style.setProperty("--p", p.toFixed(4)); setStep(Math.min(steps - 1, Math.floor(p * steps)));
    };
    const ask = () => { raf ||= requestAnimationFrame(read); };
    read(); addEventListener("scroll", ask, { passive: true }); addEventListener("resize", ask);
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", ask); removeEventListener("resize", ask); };
  }, [steps]);
  return [ref, step];
}

const Rise = ({ text }: { text: string }) => text.split(" ").map((x, i) => <span key={i}><span className="rise"><span style={vars({ "--i": i })}>{x}</span></span>{" "}</span>);

/** The headline does what it promises: it says itself in a few other languages, then stays in the reader's own. */
export function Title({ text, others }: { text: string; others: { lang: string; text: string }[] }) {
  const box = useRef<HTMLSpanElement>(null), [now, setNow] = useState(-1), [before, setBefore] = useState<number | null>(null);
  useEffect(() => {
    if (still()) return;
    const room = box.current!, fits = [...room.querySelectorAll<HTMLElement>("[data-other]")].flatMap((el, i) => (others[i].text !== text && el.offsetHeight <= room.offsetHeight + 4 ? [i] : []));
    const plan = fits.flatMap((i) => [i, -1]); let at = -1, k = 0, id = 0;
    const next = () => {
      if (k >= plan.length) return;
      if (document.hidden || scrollY > innerHeight) { id = window.setTimeout(next, 1000); return; }
      setBefore(at); at = plan[k++]; setNow(at); id = window.setTimeout(next, at < 0 ? 5200 : 2600);
    };
    id = window.setTimeout(next, 3800);
    return () => { clearTimeout(id); setNow(-1); setBefore(null); };
  }, [text, others]);
  const state = (i: number) => (now === i ? "in" : before === i ? "out" : "off");
  return <h1><span className="sr">{text}</span>
    <span className="title" ref={box} aria-hidden="true">
      <span data-state={state(-1)} key={text}><Rise text={text} /></span>
      {others.map((o, i) => <span key={o.lang} data-other data-state={state(i)} lang={o.lang} dir={o.lang === "ar" ? "rtl" : "ltr"}><Rise text={o.text} /></span>)}
    </span></h1>;
}

/** Two voices crossing the whole page towards each other. Whoever is speaking makes their side swing. */
export function Strands({ left, right }: { left: () => number; right: () => number }) {
  const canvas = useRef<HTMLCanvasElement>(null), get = useRef({ left, right });
  useEffect(() => { get.current = { left, right }; });
  useEffect(() => {
    const c = canvas.current!, g = c.getContext("2d")!, power = [0.3, 0.3], calm = still(); let raf = 0, w = 0, h = 0;
    const draw = (now: number) => {
      const t = now / 1000; g.clearRect(0, 0, w, h); g.lineWidth = 2;
      for (const side of [0, 1]) {
        const want = 0.3 + Math.min(0.8, Math.sqrt(side ? get.current.right() : get.current.left()) * 1.3);
        power[side] += (want - power[side]) * (want > power[side] ? 0.16 : 0.035);
        g.strokeStyle = side ? "#FFFFFF" : "#FFD21F";
        for (let i = 0; i < 7; i++) {
          g.globalAlpha = (0.2 + 0.6 * power[side]) * (1 - i / 10); g.beginPath();
          for (let x = 0; x <= w / 2 + 8; x += 8) {
            const far = x / (w / 2), swell = Math.sin(Math.PI * Math.min(1, far * 0.9 + 0.1));
            const y = h / 2 + Math.sin(far * (5 + i * 0.35) - t * (1.5 + i * 0.09) + i * 0.5) * Math.cos(far * 2.3 + t * 0.4 + i * 0.2) * swell * power[side] * h * (0.46 - i * 0.03);
            g.lineTo(side ? w - x : x, y);
          }
          g.stroke();
        }
      }
      if (!calm) raf = requestAnimationFrame(draw);
    };
    const go = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };
    const fit = new ResizeObserver(() => { const r = Math.min(2, devicePixelRatio || 1); w = c.clientWidth; h = c.clientHeight; c.width = w * r; c.height = h * r; g.setTransform(r, 0, 0, r, 0, 0); go(); });
    const eye = new IntersectionObserver(([e]) => { if (e.isIntersecting) go(); else cancelAnimationFrame(raf); });
    fit.observe(c); eye.observe(c);
    return () => { cancelAnimationFrame(raf); fit.disconnect(); eye.disconnect(); };
  }, []);
  return <canvas ref={canvas} className="strands" aria-hidden="true" />;
}

const bars = Array.from({ length: 72 }, (_, i) => Math.round(16 + 84 * Math.abs(Math.sin(i * 0.83 + 0.6) * Math.sin(i * 0.29 + 0.5)) ** 0.8));
/** Where two colours meet, the edge is a voice. The bars grow as it scrolls in. */
export const Edge = ({ color, on }: { color: string; on?: string }) => <div className={`edge ${on ? "" : "far"}`} style={{ color, background: on }} aria-hidden="true">{bars.map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div>;

/** Counts up to a number once, the first time it is seen. */
export function useCount(to: number, seen: boolean) {
  const [n, setN] = useState(to), done = useRef(false);
  useEffect(() => { if (!still()) setN(1); }, []);
  useEffect(() => {
    if (!seen || done.current || still()) return;
    done.current = true; const from = performance.now(); let raf = 0;
    const tick = (now: number) => { const p = Math.min(1, Math.max(0, (now - from) / 1500)); setN(Math.max(1, Math.round(to * (1 - (1 - p) ** 4)))); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setN(to); };
  }, [seen, to]);
  return n;
}
