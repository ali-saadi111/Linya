// How the two browsers find each other. The relay carries the call when a network blocks a direct
// connection, which mobile networks often do. It can't listen in: the voices stay encrypted.
import { createHmac, randomBytes } from "node:crypto";
export function ice() {
  const host = process.env.DOMAIN, secret = process.env.TURN_SECRET;
  if (!host || !secret) return [{ urls: "stun:stun.cloudflare.com:3478" }];
  const username = `${Math.floor(Date.now() / 1000) + 12 * 3600}:${randomBytes(6).toString("hex")}`, // its own name, so nobody shares a quota
    credential = createHmac("sha1", secret).update(username).digest("base64");
  return [{ urls: `stun:${host}:3478` }, { urls: [`turn:${host}:3478?transport=udp`, `turn:${host}:3478?transport=tcp`], username, credential }];
}
