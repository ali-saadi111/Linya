"use client";
import { useEffect, useRef } from "react";

/**
 * Words that arrive one after another. When a translation is corrected, only the words that changed come in again.
 * After "Animated Text" by Build UI on 21st.dev.
 */
export function Words({ text, lang }: { text: string; lang?: string }) {
  const delays = useRef(new Map<string, number>()), words = text.trim().split(/\s+/);
  let fresh = 0; const keys = words.map((x, i) => `${i} ${x}`);
  for (const k of delays.current.keys()) if (!keys.includes(k)) delays.current.delete(k);
  for (const k of keys) if (!delays.current.has(k)) delays.current.set(k, Math.min(fresh++ * 55, 900));
  return <span dir="auto" lang={lang}>{words.map((x, i) => <span key={keys[i]} className="word" style={{ animationDelay: `${delays.current.get(keys[i])}ms` }}>{x}{i < words.length - 1 ? " " : ""}</span>)}</span>;
}

/**
 * Two voices in one line: theirs comes in from one side in yellow, yours from the other in white, and they meet in the middle.
 * After "Live Waveform" by ElevenLabs UI on 21st.dev.
 */
export function Wave({ theirs, mine }: { theirs?: () => number; mine: () => number }) {
  const canvas = useRef<HTMLCanvasElement>(null), get = useRef({ theirs, mine });
  get.current = { theirs, mine };
  useEffect(() => {
    const c = canvas.current!, g = c.getContext("2d")!, past = { a: [] as number[], b: [] as number[] }, step = 8, thick = 4;
    let raf = 0, last = 0, w = 0, h = 0;
    const fit = new ResizeObserver(() => { const r = devicePixelRatio || 1; w = c.clientWidth; h = c.clientHeight; c.width = w * r; c.height = h * r; g.setTransform(r, 0, 0, r, 0, 0); });
    fit.observe(c);
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 40) return; last = now;
      const half = Math.floor(w / 2 / step);
      past.a.unshift(Math.min(1, Math.sqrt(get.current.theirs?.() ?? 0))); past.b.unshift(Math.min(1, Math.sqrt(get.current.mine())));
      past.a.length = past.b.length = Math.max(1, half);
      g.clearRect(0, 0, w, h);
      for (const [list, color, from] of [[past.a, "#FFD21F", 0], [past.b, "#FFFFFF", 1]] as const)
        for (let i = 0; i < half; i++) {
          const v = list[i] ?? 0, tall = Math.max(thick, v * h * (1 - (i / half) * 0.65)), x = from ? w - (i + 1) * step : i * step + (step - thick);
          g.globalAlpha = 0.22 + Math.min(0.78, v * 1.5) * (1 - (i / half) * 0.55); g.fillStyle = color;
          g.beginPath(); g.roundRect(x, (h - tall) / 2, thick, tall, thick / 2); g.fill();
        }
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); fit.disconnect(); };
  }, []);
  return <canvas ref={canvas} className="wave" aria-hidden="true" />;
}
