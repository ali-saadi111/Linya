"use client";
import { useEffect, useRef, useState } from "react";
import { wordsFor } from "@/lib/words";
import { LanguagePicker } from "./LanguagePicker";
import { Mark } from "./Mark";

type Result = { model: string; ms?: number; first?: number; heard?: string; out?: string; error?: string };
/** For the owner: say one sentence and see how each Gemini model hears and translates it, and how fast. */
export function Compare() {
  const [owner, setOwner] = useState<boolean | null>(null), [from, setFrom] = useState("pl"), [to, setTo] = useState("en"), [state, setState] = useState<"" | "rec" | "wait">(""), [res, setRes] = useState<Result[]>([]), [error, setError] = useState("");
  const stop = useRef<(() => Promise<void>) | null>(null), w = wordsFor("en");
  useEffect(() => { fetch("/api/me").then((r) => r.json()).then((d) => setOwner(d.owner), () => setOwner(false)); }, []);
  async function record() {
    setError("");
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }), ctx = new AudioContext(), parts: ArrayBuffer[] = [];
      await ctx.audioWorklet.addModule("/tap.js");
      const tap = new AudioWorkletNode(ctx, "tap"); ctx.createMediaStreamSource(mic).connect(tap).connect(ctx.destination);
      tap.port.onmessage = ({ data }) => { if (parts.length < 280) parts.push(data.pcm); };
      stop.current = async () => {
        mic.getTracks().forEach((t) => t.stop()); void ctx.close(); setState("wait");
        const r = await fetch(`/api/check?from=${from}&to=${to}`, { method: "POST", body: new Blob(parts) }).catch(() => null);
        if (r?.ok) setRes(await r.json()); else setError("That didn’t work. Record at least one second."); setState("");
      };
      setState("rec");
    } catch { setError(w.noMic); }
  }
  return (
    <div className="shell"><header className="purple top"><Mark /></header><main><h1>Compare translators</h1>
      {owner === false ? <p className="lead">Open the owner link first. It’s printed when the server starts.</p> : <>
        <p className="lead">Say one sentence the way you’d say it in a call. Every model gets the same recording.</p>
        <div className="row"><LanguagePicker label="Spoken" value={from} onChange={setFrom} w={w} /><LanguagePicker label="Read in" value={to} onChange={setTo} w={w} />
          <button className="button" disabled={state === "wait" || !owner} onClick={() => (state === "rec" ? void stop.current?.() : void record())}>{state === "rec" ? "Stop and compare" : state === "wait" ? "Comparing" : "Record"}</button></div>{error && <p className="error" role="alert">{error}</p>}
        {res.map((r) => <article className="result" key={r.model}><h2>{r.model}</h2>{r.error ? <p className="error">{r.error}</p> : <><p dir="auto">{r.heard}</p><p dir="auto"><b>{r.out}</b></p><small>First words after {r.first} ms, finished after {r.ms} ms</small></>}</article>)}
        {res.length > 0 && <p className="note">To use a model for calls, put TRANSLATE_MODEL=its name in .env and restart.</p>}</>}
    </main></div>
  );
}
