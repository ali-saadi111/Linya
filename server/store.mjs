// Minutes, call links and the waiting list.
import { randomBytes } from "node:crypto";
import { db } from "./db.mjs";

export const newId = (n = 9) => randomBytes(n).toString("base64url");
export const TRIAL = (Number(process.env.FREE_MINUTES) || 5) * 60;
const NETWORK_DAILY = TRIAL * 10;                                      // so nobody restarts the trial forever
const MONTHLY = () => (Number(process.env.MONTHLY_HOURS) || 10) * 3600; // the spending limit
const DAY = 86_400_000;

const day = () => new Date().toISOString().slice(0, 10);
export const used = (id) => db.get("SELECT seconds FROM used WHERE id = ?", id)?.seconds ?? 0;
export const left = (id) => Math.max(0, TRIAL - used(id));
export const month = () => ({ seconds: db.get("SELECT seconds FROM months WHERE month = ?", day().slice(0, 7))?.seconds ?? 0, limit: MONTHLY() });

/** Takes one second of translation time. Returns why not, if there is none. */
export function spend(id, net, unlimited) {
  const d = day();
  if (month().seconds >= MONTHLY()) return "cap";
  if (!unlimited) {
    if (left(id) <= 0) return "out";
    if ((db.get("SELECT seconds FROM nets WHERE day = ? AND net = ?", d, net)?.seconds ?? 0) >= NETWORK_DAILY) return "network";
    db.run("INSERT INTO nets VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET seconds = seconds + 1", d, net);
  }
  db.run("INSERT INTO used VALUES (?, 1) ON CONFLICT DO UPDATE SET seconds = seconds + 1", id);
  db.run("INSERT INTO months VALUES (?, 1) ON CONFLICT DO UPDATE SET seconds = seconds + 1", d.slice(0, 7));
  return null;
}

export const rooms = {
  get: (id) => db.get("SELECT * FROM rooms WHERE id = ? AND (ends IS NULL OR ends > ?)", id, Date.now()) ?? null,
  add({ team = null, host, user = null, net, name, save = false, stays = false }) {
    const id = newId(), now = Date.now();
    db.run("INSERT INTO rooms (id, team, host, user, net, name, save, made, ends) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", id, team, host, user, net, name, save ? 1 : 0, now, stays ? null : now + DAY);
    return id;
  },
  save: (id, on) => db.run("UPDATE rooms SET save = ? WHERE id = ?", on ? 1 : 0, id),
  /** How much of today's allowance for new links is gone. 1 is all of it. */
  today: (host, net) => Math.max(db.get("SELECT count(*) n FROM rooms WHERE host = ? AND made > ?", host, Date.now() - DAY).n / 30, db.get("SELECT count(*) n FROM rooms WHERE net = ? AND made > ?", net, Date.now() - DAY).n / 100),
};
export function addEmail(e) {
  if (db.get("SELECT count(*) n FROM emails").n >= 20_000) return false;
  db.run("INSERT OR IGNORE INTO emails VALUES (?, ?)", e, Date.now());
  return true;
}

const tries = new Map();
/** True when something happened too often. Kept in memory: a restart forgives. */
export function tooOften(key, most, ms) {
  const now = Date.now(), t = (tries.get(key) ?? []).filter((x) => now - x < ms);
  t.push(now); tries.set(key, t);
  if (tries.size > 20_000) for (const [k, v] of tries) if (now - v.at(-1) > 3_600_000) tries.delete(k);
  return t.length > most;
}
