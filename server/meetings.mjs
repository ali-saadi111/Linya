// Saved calls: who was there, what was said, and the notes written afterwards.
import { db, plain } from "./db.mjs";
import { same } from "./languages.mjs";
import { translateNotes, writeNotes } from "./notes.mjs";
import { newId } from "./store.mjs";
import * as teams from "./teams.mjs";

const parse = (m) => m && { ...m, notes: JSON.parse(m.notes) };
export const get = (id) => parse(db.get("SELECT * FROM meetings WHERE id = ?", id)) ?? null;
export function start({ room, team, host, user, lang }) {
  const id = newId();
  db.run("INSERT INTO meetings (id, room, team, host, user, lang, started) VALUES (?, ?, ?, ?, ?, ?, ?)", id, room, team, host, user, lang, Date.now());
  return id;
}
export const attend = (id, p, person, user, name, lang) => db.run("INSERT INTO attended VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT DO UPDATE SET user = ?4, name = ?5, lang = ?6", id, p, person, user, name, lang);
export const keepLine = (id, l) => db.run("INSERT INTO lines VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) ON CONFLICT DO UPDATE SET heard = ?7, out = ?8", id, l.id, l.p, l.name, l.lang, l.at, l.heard, JSON.stringify(l.out ?? {}));
export const dropLine = (id, n) => db.run("DELETE FROM lines WHERE meeting = ? AND n = ?", id, n);
export const people = (id) => db.all("SELECT p, name, lang FROM attended WHERE meeting = ? ORDER BY p", id);
export const lines = (id) => db.all("SELECT n, p, name, lang, at, heard, out FROM lines WHERE meeting = ? ORDER BY n", id).map((l) => ({ ...l, out: JSON.parse(l.out) }));

const state = (id, s) => db.run("UPDATE meetings SET state = ? WHERE id = ?", s, id);
/** Everyone has left: write the notes, first in the host's language, then in the others'. */
export async function finish(id) {
  const m = get(id); if (!m) return;
  const said = lines(id);
  if (!said.length) return void db.run("DELETE FROM meetings WHERE id = ?", id);
  db.run("UPDATE meetings SET ended = COALESCE(ended, ?), state = 'writing' WHERE id = ?", said.at(-1).at + 1000, id);
  if (!process.env.GEMINI_API_KEY) return void state(id, "failed");
  try {
    const who = people(id), first = await writeNotes({ lines: said, people: who, lang: m.lang, started: m.started, words: teams.vocabulary(m.team) });
    db.together(() => {
      if (!get(id)) return; // deleted meanwhile
      db.run("UPDATE meetings SET notes = ?, title = CASE title WHEN '' THEN ? ELSE title END WHERE id = ?", JSON.stringify({ [m.lang]: first }), first.title, id);
      db.run("DELETE FROM tasks WHERE meeting = ?", id);
      for (const t of first.tasks) teams.addTask({ team: m.team, meeting: id, text: { [m.lang]: t.what }, who: t.who, due: t.due });
    });
    const others = who.map((p) => p.lang).filter((l, i, a) => !same(l, m.lang) && a.findIndex((x) => same(x, l)) === i).slice(0, 5);
    await Promise.all(others.map((l) => alsoIn(id, l).catch((e) => console.error("notes:", l, e.message))));
    state(id, "ready");
  } catch (e) { console.error("notes:", e.status ?? "", e.message); state(id, get(id)?.notes[m.lang] ? "ready" : "failed"); }
}
/** The same notes in one more language, the tasks included. */
export async function alsoIn(id, lang) {
  const m = get(id), from = m?.notes[m.lang]; if (!from || m.notes[lang]) return;
  const to = await translateNotes(from, lang);
  db.together(() => {
    const now = get(id); if (!now) return;
    db.run("UPDATE meetings SET notes = ? WHERE id = ?", JSON.stringify({ ...now.notes, [lang]: to }), id);
    teams.tasks("meeting = ?", id).sort((a, b) => a.id - b.id).forEach((t) => { const i = from.tasks.findIndex((x) => x.what === t.text[m.lang]); if (i >= 0 && to.tasks[i]) teams.changeTask({ ...t, text: { ...t.text, [lang]: to.tasks[i].what } }); });
  });
}
/** Calls that were cut off when the server stopped. */
export const unfinished = () => db.all("SELECT id FROM meetings WHERE state IN ('live', 'writing')").map((m) => m.id);

/** What someone may do with a meeting: null, "read" or "edit". */
export function access(m, me, share) {
  if (!m) return null;
  if (me && (m.host === me.id || (me.user && (m.user === me.user.id || teams.isIn(m.team, me.user.id))))) return "edit";
  if (me && db.get("SELECT 1 FROM attended WHERE meeting = ? AND (person = ? OR (user IS NOT NULL AND user = ?))", m.id, me.id, me.user?.id ?? "")) return "read";
  return share && m.share && share === m.share ? "read" : null;
}
export const mayDelete = (m, me) => !!me && (m.team ? teams.owns(m.team, me.user?.id) || (!!m.user && m.user === me.user?.id) : m.host === me.id || (!!m.user && m.user === me.user?.id));
export const rename = (id, t) => db.run("UPDATE meetings SET title = ? WHERE id = ?", t, id);
export function share(id, on) { const code = on ? get(id).share ?? newId(12) : null; db.run("UPDATE meetings SET share = ? WHERE id = ?", code, id); return code; }
export const remove = (id) => db.run("DELETE FROM meetings WHERE id = ?", id);

const brief = (m) => ({ id: m.id, title: m.title, team: m.team, teamName: m.teamName, state: m.state, started: m.started, ended: m.ended, lang: m.lang, titles: Object.fromEntries(Object.entries(JSON.parse(m.notes)).map(([l, n]) => [l, n.title])), people: people(m.id).map((p) => p.name) });
export const ofTeam = (team) => db.all("SELECT * FROM meetings WHERE team = ? ORDER BY started DESC LIMIT 200", team).map(brief);
export const ofPerson = (me) => db.all("SELECT m.*, t.name teamName FROM meetings m LEFT JOIN teams t ON t.id = m.team WHERE m.id IN (SELECT id FROM meetings WHERE host = ?1 OR (user IS NOT NULL AND user = ?2) UNION SELECT meeting FROM attended WHERE person = ?1 OR (user IS NOT NULL AND user = ?2) UNION SELECT id FROM meetings WHERE team IN (SELECT team FROM members WHERE user = ?2)) ORDER BY m.started DESC LIMIT 50", me.id, me.user?.id ?? "").map(brief);
/** Finds words in what a group has said, in every language it was translated into. */
export function search(team, q) {
  return db.all("SELECT l.meeting, l.name, l.heard, l.out, l.at, m.title, m.started FROM lines l JOIN meetings m ON m.id = l.meeting WHERE m.team = ?1 AND said(?2, l.heard, l.out) ORDER BY l.at DESC LIMIT 60", team, plain(q)).map((l) => ({ ...l, out: JSON.parse(l.out) }));
}
