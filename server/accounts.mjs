// Accounts and signing in. Passwords are only kept as scrypt hashes, sign-ins only as hashes of their token.
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { db } from "./db.mjs";
import { newId, used } from "./store.mjs";

const scrypt = promisify(scryptCb), COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const hash = (t) => createHash("sha256").update(t).digest("base64url");
const SESSION = 180 * 86_400_000, RESET = 86_400_000;

async function seal(password) { const salt = randomBytes(16); return `${salt.toString("base64")}.${(await scrypt(password.normalize("NFKC"), salt, 32, COST)).toString("base64")}`; }
const nobody = await seal(newId(24)); // checked when the email is unknown, so both answers take the same time
async function matches(password, sealed) { const [salt, key] = sealed.split(".").map((x) => Buffer.from(x, "base64")); return timingSafeEqual(await scrypt(password.normalize("NFKC"), salt, 32, COST), key); }

export const cleanEmail = (e) => { const s = typeof e === "string" ? e.trim().toLowerCase() : ""; return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null; };
export const goodPassword = (p) => typeof p === "string" && p.length >= 8 && p.length <= 200;
const plain = (u) => u && { id: u.id, email: u.email, name: u.name, lang: u.lang, unlimited: !!u.unlimited };
/** The name under which an account's minutes are counted. */
export const purse = (userId) => `u:${userId}`;

export async function signUp({ email, password, name, lang, visitor }) {
  const id = newId(), pass = await seal(password);
  try { db.run("INSERT INTO users (id, email, name, lang, pass, made) VALUES (?, ?, ?, ?, ?, ?)", id, email, name, lang, pass, Date.now()); }
  catch (e) { if (/UNIQUE/.test(e.message)) return null; throw e; }
  db.run("INSERT OR IGNORE INTO used VALUES (?, ?)", purse(id), used(visitor)); // minutes already used stay used
  claim(id, visitor);
  return id;
}
export async function signIn(email, password, visitor) {
  const u = email && db.get("SELECT * FROM users WHERE email = ?", email);
  const ok = await matches(String(password ?? ""), u?.pass ?? nobody);
  if (!u || !ok) return null;
  claim(u.id, visitor);
  return u.id;
}
/** Meetings held in this browser before signing in now belong to the account. */
function claim(user, visitor) {
  db.run("UPDATE meetings SET user = ? WHERE host = ? AND user IS NULL AND team IS NULL", user, visitor);
  db.run("UPDATE attended SET user = ? WHERE person = ? AND user IS NULL", user, visitor);
}
export function openSession(user) { const t = newId(32); db.run("INSERT INTO sessions VALUES (?, ?, ?)", hash(t), user, Date.now() + SESSION); return t; }
export const closeSession = (t) => db.run("DELETE FROM sessions WHERE token = ?", hash(t));
export const bySession = (t) => (t ? plain(db.get("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user WHERE s.token = ? AND s.ends > ?", hash(t), Date.now())) ?? null : null);
export const rename = (id, name, lang) => db.run("UPDATE users SET name = ?, lang = ? WHERE id = ?", name, lang, id);
export const checkPassword = async (id, p) => matches(String(p ?? ""), db.get("SELECT pass FROM users WHERE id = ?", id)?.pass ?? nobody);
/** A new password signs out every other device. */
export async function setPassword(id, p) { const pass = await seal(p); db.together(() => { db.run("UPDATE users SET pass = ? WHERE id = ?", pass, id); db.run("DELETE FROM sessions WHERE user = ?", id); db.run("DELETE FROM resets WHERE user = ?", id); }); }
export const remove = (id) => db.together(() => {
  db.run("DELETE FROM meetings WHERE user = ? AND team IS NULL", id); // and with them their lines, notes and tasks
  db.run("DELETE FROM used WHERE id = ?", purse(id));
  db.run("DELETE FROM users WHERE id = ?", id);                       // and with it their teams
});
export function resetLink(id) { const t = newId(24); db.run("DELETE FROM resets WHERE user = ?", id); db.run("INSERT INTO resets VALUES (?, ?, ?)", hash(t), id, Date.now() + RESET); return t; }
export const byReset = (t) => (typeof t === "string" ? db.get("SELECT user FROM resets WHERE token = ? AND ends > ?", hash(t), Date.now())?.user ?? null : null);
