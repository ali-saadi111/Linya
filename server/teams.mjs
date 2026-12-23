// Working groups: who is in them, their own meeting link, the words they use, and what they have to do.
import { purse } from "./accounts.mjs";
import { db } from "./db.mjs";
import { newId, rooms } from "./store.mjs";

export const mine = (user) => db.all("SELECT t.id, t.name, t.owner = ?1 AS owner, (SELECT count(*) FROM members WHERE team = t.id) people, (SELECT id FROM rooms WHERE team = t.id) room, (SELECT count(*) FROM tasks WHERE team = t.id AND done = 0) open FROM teams t JOIN members m ON m.team = t.id AND m.user = ?1 ORDER BY t.name COLLATE NOCASE", user).map((t) => ({ ...t, owner: !!t.owner }));
export const isIn = (team, user) => !!(team && user && db.get("SELECT 1 FROM members WHERE team = ? AND user = ?", team, user));
export const owns = (team, user) => !!(team && user && db.get("SELECT 1 FROM teams WHERE id = ? AND owner = ?", team, user));

export function create(user, name, net) {
  const id = newId();
  db.together(() => {
    db.run("INSERT INTO teams VALUES (?, ?, ?, ?, ?)", id, name, user, newId(12), Date.now());
    db.run("INSERT INTO members VALUES (?, ?, ?)", id, user, Date.now());
    rooms.add({ team: id, host: purse(user), user, net, name, save: true, stays: true });
  });
  return id;
}
export function read(id, user) {
  const t = db.get("SELECT * FROM teams WHERE id = ?", id);
  return {
    id, name: t.name, owner: t.owner === user, code: t.code, room: db.get("SELECT id FROM rooms WHERE team = ?", id)?.id,
    people: db.all("SELECT u.id, u.name, u.lang, u.id = ?2 AS owner FROM members m JOIN users u ON u.id = m.user WHERE m.team = ?1 ORDER BY m.joined", id, t.owner).map((p) => ({ ...p, owner: !!p.owner, you: p.id === user })),
    words: db.all("SELECT id, word, note FROM words WHERE team = ? ORDER BY word COLLATE NOCASE", id),
    tasks: tasks("team = ?", id),
  };
}
export function rename(id, name) { db.run("UPDATE teams SET name = ? WHERE id = ?", name, id); db.run("UPDATE rooms SET name = ? WHERE team = ?", name, id); }
export const close = (id) => db.run("DELETE FROM teams WHERE id = ?", id);
export const out = (id, user) => db.run("DELETE FROM members WHERE team = ? AND user = ?", id, user);
export const newCode = (id) => { const c = newId(12); db.run("UPDATE teams SET code = ? WHERE id = ?", c, id); return c; };
export const invited = (code) => db.get("SELECT t.id, t.name, u.name host, (SELECT count(*) FROM members WHERE team = t.id) people FROM teams t JOIN users u ON u.id = t.owner WHERE t.code = ?", String(code)) ?? null;
export function enter(code, user) { const t = invited(code); if (!t) return null; if (t.people >= 200 && !isIn(t.id, user)) return null; db.run("INSERT OR IGNORE INTO members VALUES (?, ?, ?)", t.id, user, Date.now()); return t.id; }

export function addWord(team, word, note) { if (db.get("SELECT count(*) n FROM words WHERE team = ?", team).n >= 300) return false; db.run("INSERT INTO words (team, word, note) VALUES (?, ?, ?)", team, word, note); return true; }
export const dropWord = (team, id) => db.run("DELETE FROM words WHERE team = ? AND id = ?", team, id);
/** What the interpreter has to know about this group's names and terms. */
export const vocabulary = (team) => (team ? db.all("SELECT word, note FROM words WHERE team = ? LIMIT 300", team).map((w) => (w.note ? `${w.word} (${w.note})` : w.word)) : []);

const task = (t) => ({ ...t, text: JSON.parse(t.text), done: !!t.done });
export const tasks = (where, ...v) => db.all(`SELECT k.id, k.team, k.meeting, k.text, k.who, k.due, k.done, k.made, m.title FROM tasks k LEFT JOIN meetings m ON m.id = k.meeting WHERE k.${where} ORDER BY k.done, k.due = '', k.due, k.id LIMIT 500`, ...v).map(task);
export const taskById = (id) => { const t = db.get("SELECT * FROM tasks WHERE id = ?", id); return t ? task(t) : null; };
export const addTask = ({ team = null, meeting = null, text, who = "", due = "" }) => Number(db.run("INSERT INTO tasks (team, meeting, text, who, due, made) VALUES (?, ?, ?, ?, ?, ?)", team, meeting, JSON.stringify(text), who, due, Date.now()).lastInsertRowid);
export const changeTask = (t) => db.run("UPDATE tasks SET text = ?, who = ?, due = ?, done = ? WHERE id = ?", JSON.stringify(t.text), t.who, t.due, t.done ? 1 : 0, t.id);
export const dropTask = (id) => db.run("DELETE FROM tasks WHERE id = ?", id);
/** Everything still to do in someone's groups and own calls. */
export const openTasks = (user) => db.all("SELECT k.id, k.team, k.meeting, k.text, k.who, k.due, k.done, k.made, m.title, t.name teamName FROM tasks k LEFT JOIN meetings m ON m.id = k.meeting LEFT JOIN teams t ON t.id = k.team WHERE k.done = 0 AND (k.team IN (SELECT team FROM members WHERE user = ?1) OR (k.team IS NULL AND k.meeting IN (SELECT id FROM meetings WHERE user = ?1))) ORDER BY k.due = '', k.due, k.id DESC LIMIT 100", user).map(task);
