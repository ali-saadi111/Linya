"use client";
import { useCallback, useEffect, useState } from "react";
export type Reply<T> = { ok: true; data: T } | { ok: false; status: number; error: string };
export async function ask<T = Record<string, never>>(path: string, body?: object): Promise<Reply<T>> {
  try {
    const r = await fetch(`/api${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" }), data = await r.json();
    return r.ok ? { ok: true, data } : { ok: false, status: r.status, error: data.error ?? "server" };
  } catch { return { ok: false, status: 0, error: "noNet" }; }
}
/** Something the server knows, and a way to ask again. */
export function useData<T>(path: string) {
  const [data, setData] = useState<T | null>(null), [status, setStatus] = useState(0);
  const load = useCallback(async () => { const r = await ask<T>(path); if (r.ok) setData(r.data); setStatus(r.ok ? 200 : r.status || 1); return r.ok ? r.data : null; }, [path]);
  useEffect(() => { void load(); }, [load]);
  return { data, status, load };
}
export type User = { id: string; email: string; name: string; lang: string; unlimited: boolean };
export type Me = { left: number | null; total: number; owner: boolean; ready: boolean; user: User | null; teams: { id: string; name: string; room: string }[] };
export type Task = { id: number; team: string | null; meeting: string | null; title?: string; teamName?: string; text: Record<string, string>; who: string; due: string; done: boolean };
export type Brief = { id: string; title: string; teamName?: string; state: string; started: number; ended: number | null; lang: string; titles: Record<string, string>; people: string[] };
export type Notes = { title: string; summary: string; points: string[]; decisions: string[]; questions: string[]; tasks: { what: string; who: string; due: string }[] };
const base = (l: string) => l.split("-")[0];
/** The entry in someone's language, or else the one it was written in. */
export function inMine<T>(o: Record<string, T>, lang: string, first?: string): T | undefined { return o[Object.keys(o).find((l) => l === lang) ?? Object.keys(o).find((l) => base(l) === base(lang)) ?? first ?? Object.keys(o)[0]]; }
export const day = (ms: number, lang: string, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }) => new Date(ms).toLocaleDateString(/^ar/.test(lang) ? `${lang}-u-nu-latn` : lang, o); // the same digits as everywhere else on the site
