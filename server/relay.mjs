// How the two browsers find each other. The relay carries the call when a network blocks a direct
// connection, which mobile networks often do. It can't listen in: the voices stay encrypted.
import { createHmac, randomBytes } from "node:crypto";

const STUN = [{ urls: "stun:stun.cloudflare.com:3478" }];
const LASTS = 24 * 3600, RENEW = 3_600_000, RETRY = 60_000; // names last a day and are renewed every hour, so none runs out during a call
let hosted = null, until = 0;

/** Cloudflare's relay, for a server that can't open ports of its own. */
async function renew() {
  let next = RETRY;
  try {
    const res = await fetch(`${process.env.TURN_BASE || "https://rtc.live.cloudflare.com"}/v1/turn/keys/${encodeURIComponent(process.env.CLOUDFLARE_TURN_KEY_ID)}/credentials/generate-ice-servers`, {
      method: "POST", signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_TURN_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: LASTS }),
    });
    if (!res.ok) throw new Error(`Cloudflare answered ${res.status}`);
    // Browsers refuse port 53 and waste time on it.
    const list = [(await res.json()).iceServers ?? []].flat().map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => !/:53(\?|$)/.test(u)) })).filter((s) => s.urls.length);
    if (!list.some((s) => s.credential)) throw new Error("Cloudflare sent no relay");
    if (!hosted) console.log("relay: Cloudflare is ready");
    hosted = list; until = Date.now() + LASTS * 1000; next = RENEW;
  } catch (e) { console.error(`relay: ${e.message}. Calls still work where a direct connection is possible.`); }
  setTimeout(renew, next).unref();
}
/** Asks for the first names before anyone calls. */
export async function prepare() { if (process.env.CLOUDFLARE_TURN_KEY_ID && process.env.CLOUDFLARE_TURN_TOKEN) await renew(); }

export function ice() {
  if (hosted && Date.now() < until) return hosted;
  const host = process.env.DOMAIN, secret = process.env.TURN_SECRET;
  if (!host || !secret) return STUN;
  const username = `${Math.floor(Date.now() / 1000) + 12 * 3600}:${randomBytes(6).toString("hex")}`, // its own name, so nobody shares a quota
    credential = createHmac("sha1", secret).update(username).digest("base64");
  return [{ urls: `stun:${host}:3478` }, { urls: [`turn:${host}:3478?transport=udp`, `turn:${host}:3478?transport=tcp`], username, credential }];
}
