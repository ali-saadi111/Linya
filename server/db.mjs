// The database: one SQLite file in .data, with a copy of it made every night.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const DIR = process.env.DATA_DIR || join(process.cwd(), ".data");
mkdirSync(DIR, { recursive: true });
const sql = new DatabaseSync(join(DIR, "linya.db"));
sql.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL");

/** The same word, however it's written: Łódź finds łódź and lodz, and Arabic is found with or without its vowel marks. */
export const plain = (s) => String(s ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ł/g, "l").replace(/ى/g, "ي").replace(/ة/g, "ه");
sql.function("said", { deterministic: true }, (q, heard, out) => plain(heard).includes(q) || Object.values(JSON.parse(out)).some((t) => plain(t).includes(q)) ? 1 : 0);

// Each step runs once, in order. Add new ones at the end, never change an old one.
const steps = [`
  CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, lang TEXT NOT NULL, pass TEXT NOT NULL, unlimited INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL);
  CREATE TABLE sessions (token TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, ends INTEGER NOT NULL);
  CREATE TABLE resets (token TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, ends INTEGER NOT NULL);
  CREATE TABLE teams (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT NOT NULL REFERENCES users ON DELETE CASCADE, code TEXT NOT NULL UNIQUE, made INTEGER NOT NULL);
  CREATE TABLE members (team TEXT NOT NULL REFERENCES teams ON DELETE CASCADE, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, joined INTEGER NOT NULL, PRIMARY KEY (team, user));
  CREATE INDEX members_user ON members (user);
  CREATE TABLE words (id INTEGER PRIMARY KEY, team TEXT NOT NULL REFERENCES teams ON DELETE CASCADE, word TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
  CREATE INDEX words_team ON words (team);
  CREATE TABLE rooms (id TEXT PRIMARY KEY, team TEXT REFERENCES teams ON DELETE CASCADE, host TEXT NOT NULL, user TEXT REFERENCES users ON DELETE CASCADE, net TEXT NOT NULL, name TEXT NOT NULL, save INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL, ends INTEGER);
  CREATE INDEX rooms_host ON rooms (host, made); CREATE INDEX rooms_net ON rooms (net, made);
  CREATE TABLE meetings (id TEXT PRIMARY KEY, room TEXT NOT NULL, team TEXT REFERENCES teams ON DELETE CASCADE, host TEXT NOT NULL, user TEXT REFERENCES users ON DELETE SET NULL, title TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'live', notes TEXT NOT NULL DEFAULT '{}', share TEXT, started INTEGER NOT NULL, ended INTEGER);
  CREATE INDEX meetings_team ON meetings (team, started); CREATE INDEX meetings_host ON meetings (host); CREATE INDEX meetings_user ON meetings (user);
  CREATE TABLE attended (meeting TEXT NOT NULL REFERENCES meetings ON DELETE CASCADE, p INTEGER NOT NULL, person TEXT NOT NULL, user TEXT, name TEXT NOT NULL, lang TEXT NOT NULL, PRIMARY KEY (meeting, p));
  CREATE INDEX attended_person ON attended (person); CREATE INDEX attended_user ON attended (user);
  CREATE TABLE lines (meeting TEXT NOT NULL REFERENCES meetings ON DELETE CASCADE, n INTEGER NOT NULL, p INTEGER NOT NULL, name TEXT NOT NULL, lang TEXT NOT NULL, at INTEGER NOT NULL, heard TEXT NOT NULL, out TEXT NOT NULL, PRIMARY KEY (meeting, n));
  CREATE TABLE tasks (id INTEGER PRIMARY KEY, team TEXT REFERENCES teams ON DELETE CASCADE, meeting TEXT REFERENCES meetings ON DELETE CASCADE, text TEXT NOT NULL, who TEXT NOT NULL DEFAULT '', due TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL);
  CREATE INDEX tasks_team ON tasks (team, done); CREATE INDEX tasks_meeting ON tasks (meeting);
  CREATE TABLE used (id TEXT PRIMARY KEY, seconds INTEGER NOT NULL);
  CREATE TABLE nets (day TEXT NOT NULL, net TEXT NOT NULL, seconds INTEGER NOT NULL, PRIMARY KEY (day, net));
  CREATE TABLE months (month TEXT PRIMARY KEY, seconds INTEGER NOT NULL);
  CREATE TABLE emails (email TEXT PRIMARY KEY, made INTEGER NOT NULL);
`];
const at = sql.prepare("PRAGMA user_version").get().user_version;
for (let i = at; i < steps.length; i++) { sql.exec("BEGIN"); try { sql.exec(steps[i]); sql.exec(`PRAGMA user_version = ${i + 1}`); sql.exec("COMMIT"); } catch (e) { sql.exec("ROLLBACK"); throw e; } }

const ready = new Map();
const st = (q) => { let s = ready.get(q); if (!s) ready.set(q, (s = sql.prepare(q))); return s; };
export const db = {
  get: (q, ...v) => st(q).get(...v),
  all: (q, ...v) => st(q).all(...v),
  run: (q, ...v) => st(q).run(...v),
  /** All of it, or nothing. */
  together(f) { sql.exec("BEGIN IMMEDIATE"); try { const r = f(); sql.exec("COMMIT"); return r; } catch (e) { sql.exec("ROLLBACK"); throw e; } },
  close() { sql.close(); },
};

// Up to version 2.2 everything was in one JSON file. Take over what was in it.
const old = join(DIR, "linya.json");
if (existsSync(old)) {
  const d = JSON.parse(readFileSync(old, "utf8"));
  db.together(() => {
    for (const [id, s] of Object.entries(d.people ?? {})) db.run("INSERT OR IGNORE INTO used VALUES (?, ?)", id, s);
    for (const [day, nets] of Object.entries(d.nets ?? {})) for (const [n, s] of Object.entries(nets)) db.run("INSERT OR IGNORE INTO nets VALUES (?, ?, ?)", day, n, s);
    for (const [m, s] of Object.entries(d.months ?? {})) db.run("INSERT OR IGNORE INTO months VALUES (?, ?)", m, s);
    for (const [id, r] of Object.entries(d.rooms ?? {})) db.run("INSERT OR IGNORE INTO rooms (id, host, net, name, made, ends) VALUES (?, ?, ?, ?, ?, ?)", id, r.host, r.net, r.name, r.made, r.made + 86_400_000);
    for (const e of d.emails ?? []) db.run("INSERT OR IGNORE INTO emails VALUES (?, ?)", e, Date.now());
  });
  renameSync(old, `${old}.old`);
  console.log("Took over the minutes, links and emails of the earlier version.");
}

const DAY = 86_400_000;
/** Once a day: remove what has run out, and keep a copy of the last seven days. */
export function tidy() {
  const now = Date.now();
  db.run("DELETE FROM sessions WHERE ends < ?", now); db.run("DELETE FROM resets WHERE ends < ?", now);
  db.run("DELETE FROM rooms WHERE ends < ?", now - DAY);
  db.run("DELETE FROM nets WHERE day < ?", new Date(now - DAY).toISOString().slice(0, 10));
  db.run("DELETE FROM meetings WHERE team IS NULL AND user IS NULL AND ended < ?", now - 30 * DAY); // nobody has an account for these
  const dir = join(DIR, "copies"), file = join(dir, `linya-${new Date().toISOString().slice(0, 10)}.db`);
  mkdirSync(dir, { recursive: true });
  if (!existsSync(file)) sql.prepare("VACUUM INTO ?").run(file);
  for (const f of readdirSync(dir).sort().slice(0, -7)) rmSync(join(dir, f));
}
