// Everything the pages ask the server for. Each entry says who may use it; the work is done in the other files.
import { asText, asWord } from "./files.mjs";
import * as accounts from "./accounts.mjs";
import { db } from "./db.mjs";
import { compare } from "./gemini.mjs";
import { translates } from "./local.mjs";
import { describe, valid } from "./languages.mjs";
import * as meetings from "./meetings.mjs";
import { inCall, MOST, reword } from "./rooms.mjs";
import { addEmail, left, month, rooms, tooOften, TRIAL, used } from "./store.mjs";
import * as teams from "./teams.mjs";

export class Stop extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const no = (status, code = "no") => { throw new Stop(status, code); };
const text = (v, most, least = 0) => { const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : ""; return s.length < least ? no(400, "empty") : s; };
const lang = (v) => (valid(v) ? v : "en");
const due = (v) => (v === "" || v === undefined ? "" : typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : no(400, "date"));
const user = (c) => c.me?.user ?? no(401, "login");
const team = (c, id) => (teams.isIn(id, user(c).id) ? id : no(404));
const mine = (c, id) => (teams.owns(id, user(c).id) ? id : no(404));
const owner = (c) => (c.me?.owner ? c.me : no(404));
function meeting(c, id, need) { const m = meetings.get(id), a = meetings.access(m, c.me, c.url.searchParams.get("s")); return a === "edit" || (a && !need) ? { m, a } : no(404); }
const wallet = (me) => (me.user ? accounts.purse(me.user.id) : me.id);
const allowance = (me) => (me.user?.unlimited || me.owner ? null : left(wallet(me)));

const GET = {
  "/api/me": (c) => ({ left: c.me ? allowance(c.me) : TRIAL, total: TRIAL, owner: !!c.me?.owner, ready: translates(), user: c.me?.user ?? null, teams: c.me?.user ? teams.mine(c.me.user.id).map(({ id, name, room }) => ({ id, name, room })) : [] }),
  "/api/rooms/:id": (c, id) => { const r = rooms.get(id) ?? no(404); return { name: r.name, team: !!r.team, save: !!r.save, mine: !!c.me && (r.host === c.me.id || (!!c.me.user && (r.user === c.me.user.id || teams.isIn(r.team, c.me.user.id)))), here: inCall(id) }; },
  "/api/space": (c) => ({ teams: c.me?.user ? teams.mine(c.me.user.id).map((t) => ({ ...t, here: inCall(t.room) })) : [], meetings: c.me ? meetings.ofPerson(c.me) : [], tasks: c.me?.user ? teams.openTasks(c.me.user.id) : [] }),
  "/api/teams/:id": (c, id) => { const t = teams.read(team(c, id), user(c).id); return { ...t, here: inCall(t.room), meetings: meetings.ofTeam(id) }; },
  "/api/teams/:id/search": (c, id) => { const q = text(c.url.searchParams.get("q"), 100); return { found: q.length < 2 ? (team(c, id), []) : meetings.search(team(c, id), q) }; },
  "/api/invite/:code": (c, code) => { const t = teams.invited(code) ?? no(404); return { name: t.name, host: t.host, people: t.people, id: teams.isIn(t.id, c.me?.user?.id) ? t.id : null }; },
  "/api/meetings/:id": (c, id) => {
    const { m, a } = meeting(c, id);
    return { id: m.id, title: m.title, state: m.state, lang: m.lang, notes: m.notes, started: m.started, ended: m.ended, team: a === "edit" && m.team ? { id: m.team, name: db.get("SELECT name FROM teams WHERE id = ?", m.team).name } : null, room: a === "edit" ? m.room : null, share: a === "edit" ? m.share : null, edit: a === "edit", remove: meetings.mayDelete(m, c.me), people: meetings.people(id), lines: m.state === "live" ? [] : meetings.lines(id), tasks: teams.tasks("meeting = ?", id) };
  },
  "/api/meetings/:id/file": async (c, id) => {
    const { m } = meeting(c, id), q = c.url.searchParams, what = q.get("what") === "notes" ? "notes" : "transcript", l = lang(q.get("lang"));
    if (m.state === "live" || (what === "notes" && !m.notes[m.lang])) no(404);
    const data = { meeting: m, lines: meetings.lines(id), people: meetings.people(id), tasks: teams.tasks("meeting = ?", id) }, word = q.get("as") === "docx";
    const name = `${(m.title || "Linya").replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 60) || "Linya"} - ${what}.${word ? "docx" : "txt"}`;
    return { file: name, type: word ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "text/plain; charset=utf-8", body: word ? await asWord(what, data, l) : Buffer.from(asText(what, data, l)) };
  },
  "/api/admin": (c) => {
    owner(c);
    return { month: month(), emails: db.all("SELECT email, made FROM emails ORDER BY made DESC LIMIT 2000"), users: db.all("SELECT u.id, u.email, u.name, u.unlimited, u.made, (SELECT count(*) FROM members WHERE user = u.id) teams FROM users u ORDER BY u.made DESC LIMIT 1000").map((u) => ({ ...u, unlimited: !!u.unlimited, seconds: used(accounts.purse(u.id)) })) };
  },
};

const POST = {
  /* calls */
  "/api/rooms": async (c) => {
    if (allowance(c.me) !== null && allowance(c.me) <= 0) no(402, "out");
    if (!c.me.owner && rooms.today(wallet(c.me), c.net) >= 1) no(429, "many");
    const b = await c.json();
    return { id: rooms.add({ host: wallet(c.me), user: c.me.user?.id ?? null, net: c.net, name: text(b.name, 40), save: b.save === true }) };
  },
  "/api/waitlist": async (c) => { const e = accounts.cleanEmail((await c.json()).email) ?? no(400, "email"); return addEmail(e) ? {} : no(429, "many"); },
  "/api/check": async (c) => {
    owner(c);
    const from = c.url.searchParams.get("from"), to = c.url.searchParams.get("to"), sound = await c.bytes(32_000 * 30);
    if (!valid(from) || !valid(to) || sound.length < 16_000) no(400);
    return compare({ from: { name: "Speaker", language: describe(from) }, to: { code: to, names: ["Listener"], language: describe(to) }, pcm: new Int16Array(sound.buffer.slice(sound.byteOffset, sound.byteOffset + (sound.length & ~1))) });
  },

  /* accounts */
  "/api/signup": async (c) => {
    const b = await c.json(), email = accounts.cleanEmail(b.email) ?? no(400, "email"), name = text(b.name, 40, 1);
    if (!accounts.goodPassword(b.password)) no(400, "short");
    if (tooOften(`up ${c.net}`, 20, 3_600_000)) no(429, "many");
    const id = (await accounts.signUp({ email, password: b.password, name, lang: lang(b.lang), visitor: c.me.id })) ?? no(409, "taken");
    c.enter(accounts.openSession(id)); return {};
  },
  "/api/login": async (c) => {
    const b = await c.json(), email = accounts.cleanEmail(b.email);
    if (tooOften(`in ${c.net}`, 30, 900_000) || tooOften(`in ${email}`, 10, 900_000)) no(429, "wait");
    const id = (await accounts.signIn(email, b.password, c.me.id)) ?? no(401, "wrong");
    c.enter(accounts.openSession(id)); return {};
  },
  "/api/logout": (c) => { if (c.session) accounts.closeSession(c.session); c.enter(""); return {}; },
  "/api/account": async (c) => { const b = await c.json(); accounts.rename(user(c).id, text(b.name, 40, 1), lang(b.lang)); return {}; },
  "/api/account/password": async (c) => {
    const b = await c.json(), u = user(c);
    if (tooOften(`pw ${u.id}`, 10, 900_000)) no(429, "wait");
    if (!(await accounts.checkPassword(u.id, b.old))) no(400, "wrong");
    if (!accounts.goodPassword(b.password)) no(400, "short");
    await accounts.setPassword(u.id, b.password); c.enter(accounts.openSession(u.id)); return {};
  },
  "/api/account/delete": async (c) => { const u = user(c); if (tooOften(`pw ${u.id}`, 10, 900_000)) no(429, "wait"); if (!(await accounts.checkPassword(u.id, (await c.json()).password))) no(400, "wrong"); accounts.remove(u.id); c.enter(""); return {}; },
  "/api/reset": async (c) => {
    if (tooOften(`re ${c.net}`, 20, 900_000)) no(429, "wait");
    const b = await c.json(), id = accounts.byReset(b.token) ?? no(404, "gone");
    if (!accounts.goodPassword(b.password)) no(400, "short");
    await accounts.setPassword(id, b.password); c.enter(accounts.openSession(id)); return {};
  },

  /* groups */
  "/api/teams": async (c) => { const u = user(c), name = text((await c.json()).name, 60, 1); if (teams.mine(u.id).filter((t) => t.owner).length >= 30) no(429, "many"); return { id: teams.create(u.id, name, c.net) }; },
  "/api/teams/:id": async (c, id) => { mine(c, id); teams.rename(id, text((await c.json()).name, 60, 1)); return {}; },
  "/api/teams/:id/delete": (c, id) => { teams.close(mine(c, id)); return {}; },
  "/api/teams/:id/leave": (c, id) => { team(c, id); if (teams.owns(id, user(c).id)) no(400, "owner"); teams.out(id, user(c).id); return {}; },
  "/api/teams/:id/remove": async (c, id) => { const { user: u } = await c.json(); if (mine(c, id) && u === user(c).id) no(400, "owner"); teams.out(id, text(u, 40, 1)); teams.newCode(id); return {}; },
  "/api/teams/:id/invite": (c, id) => ({ code: teams.newCode(mine(c, id)) }),
  "/api/invite/:code": (c, code) => ({ id: teams.enter(code, user(c).id) ?? no(404) }),
  "/api/teams/:id/words": async (c, id) => { team(c, id); const b = await c.json(); if (!teams.addWord(id, text(b.word, 60, 1), text(b.note, 120))) no(429, "many"); reword(id); return {}; },
  "/api/teams/:id/words/delete": async (c, id) => { team(c, id); teams.dropWord(id, Number((await c.json()).id) || 0); reword(id); return {}; },
  "/api/teams/:id/tasks": async (c, id) => { team(c, id); const b = await c.json(); return { id: teams.addTask({ team: id, text: { [lang(b.lang)]: text(b.text, 600, 1) }, who: text(b.who, 80), due: due(b.due) }) }; },
  "/api/tasks/:id": async (c, id) => { const t = task(c, id), b = await c.json(); teams.changeTask({ ...t, text: "text" in b ? { [lang(b.lang)]: text(b.text, 600, 1) } : t.text, who: "who" in b ? text(b.who, 80) : t.who, due: "due" in b ? due(b.due) : t.due, done: typeof b.done === "boolean" ? b.done : t.done }); return {}; },
  "/api/tasks/:id/delete": (c, id) => { teams.dropTask(task(c, id).id); return {}; },

  /* meetings */
  "/api/meetings/:id": async (c, id) => { meeting(c, id, true); meetings.rename(id, text((await c.json()).title, 120, 1)); return {}; },
  "/api/meetings/:id/share": async (c, id) => { meeting(c, id, true); return { share: meetings.share(id, (await c.json()).on === true) }; },
  "/api/meetings/:id/delete": (c, id) => { const { m } = meeting(c, id, true); if (!meetings.mayDelete(m, c.me) || m.state === "live") no(403); meetings.remove(id); return {}; },
  "/api/meetings/:id/retry": (c, id) => { const { m } = meeting(c, id, true); if (m.state !== "failed") no(400); if (tooOften(`notes ${id}`, 5, 3_600_000)) no(429, "wait"); void meetings.finish(id); return {}; },
  "/api/meetings/:id/language": async (c, id) => { const { m } = meeting(c, id, true), l = lang((await c.json()).lang); if (m.state !== "ready") no(400); if (Object.keys(m.notes).length >= 12 || tooOften(`lang ${id}`, 12, 3_600_000)) no(429, "many"); await meetings.alsoIn(id, l); return {}; },

  /* for the owner of the site */
  "/api/admin/user": async (c) => { owner(c); const b = await c.json(); db.run("UPDATE users SET unlimited = ? WHERE id = ?", b.unlimited === true ? 1 : 0, text(b.id, 40, 1)); return {}; },
  "/api/admin/reset": async (c) => { owner(c); const id = text((await c.json()).id, 40, 1); if (!db.get("SELECT 1 FROM users WHERE id = ?", id)) no(404); return { token: accounts.resetLink(id) }; },
};
function task(c, id) {
  const t = teams.taskById(Number(id) || 0) ?? no(404);
  if (t.team ? teams.isIn(t.team, c.me?.user?.id) : meetings.access(meetings.get(t.meeting), c.me) === "edit") return t;
  return no(404);
}

const compile = (table) => Object.entries(table).map(([path, run]) => [new RegExp(`^${path.replace(/:\w+/g, "([\\w-]{1,64})")}$`), run]);
const routes = { GET: compile(GET), POST: compile(POST) };
export function route(method, path) { for (const [re, run] of routes[method] ?? []) { const m = path.match(re); if (m) return (c) => run(c, ...m.slice(1)); } return null; }
export { MOST };
