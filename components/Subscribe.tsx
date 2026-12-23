"use client";
import { Check } from "lucide-react";
import { useState } from "react";
import { site } from "@/lib/site";
import type { Words } from "@/lib/words";
import { Go } from "./Bits";

/** Buying, or leaving an email until there is something to buy. */
export function Subscribe({ w }: { w: Words }) {
  const [state, setState] = useState<"" | "busy" | "done" | "bad">(""), { price, checkout } = site.plan;
  if (price && checkout) return <><p>{price}</p><a className="button" href={checkout}>{w.buy}</a></>;
  if (state === "done") return <p className="done" role="status"><Check size={22} aria-hidden="true" />{w.thanks}</p>;
  return <><p>{w.subT}</p>
    <form className="mail" noValidate onSubmit={async (e) => { e.preventDefault(); setState("busy"); const email = new FormData(e.currentTarget).get("email"); const r = await fetch("/api/waitlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) }).catch(() => null); setState(r?.ok ? "done" : "bad"); }}>
      <input type="email" name="email" aria-label={w.email} placeholder={w.email} autoComplete="email" aria-invalid={state === "bad"} /><button className="button" disabled={state === "busy"}>{w.tell}{state === "busy" && <Go busy />}</button></form>
    {state === "bad" && <p className="error" role="alert">{w.badEmail}</p>}</>;
}
