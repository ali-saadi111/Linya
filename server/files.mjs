// The files people download: the transcript and the notes, as plain text or for Word.
import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { same } from "./languages.mjs";

const HEAD = {
  en: { summary: "Summary", points: "What we talked about", decisions: "Decisions", tasks: "To do", questions: "Open questions", transcript: "Transcript", people: "People", by: "by" },
  pl: { summary: "Podsumowanie", points: "O czym rozmawialiśmy", decisions: "Ustalenia", tasks: "Do zrobienia", questions: "Otwarte pytania", transcript: "Zapis rozmowy", people: "Uczestnicy", by: "do" },
  ar: { summary: "الملخص", points: "ما تحدثنا عنه", decisions: "القرارات", tasks: "المهام", questions: "أسئلة مفتوحة", transcript: "نص المحادثة", people: "المشاركون", by: "حتى" },
  fr: { summary: "Résumé", points: "Ce dont nous avons parlé", decisions: "Décisions", tasks: "À faire", questions: "Questions ouvertes", transcript: "Transcription", people: "Participants", by: "pour le" },
  es: { summary: "Resumen", points: "De qué hablamos", decisions: "Decisiones", tasks: "Tareas", questions: "Preguntas abiertas", transcript: "Transcripción", people: "Participantes", by: "para el" },
  fil: { summary: "Buod", points: "Mga napag-usapan", decisions: "Mga desisyon", tasks: "Mga gagawin", questions: "Mga bukas na tanong", transcript: "Transcript", people: "Mga kasali", by: "bago ang" },
};
const words = (l) => HEAD[l.split("-")[0]] ?? HEAD.en, rtl = (l) => /^(ar|fa|ur|sd)\b/.test(l);
const day = (ms, l) => { try { return new Date(ms).toLocaleDateString(/^ar/.test(l) ? `${l}-u-nu-latn` : l, { dateStyle: "long" }); } catch { return new Date(ms).toISOString().slice(0, 10); } };
const since = (ms) => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600); return `${h ? `${h}:` : ""}${String(Math.floor(s / 60) % 60).padStart(h ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`; };
/** A line in one language, with the original under it when they differ. */
export function inLanguage(l, lang) { const code = Object.keys(l.out).find((c) => same(c, lang)), own = same(l.lang, lang) || !code; return own ? { text: l.heard } : { text: l.out[code], original: l.heard }; }

/** The parts of a file, the same for every format. */
function parts(what, { meeting: m, lines, people, tasks }, lang) {
  const w = words(lang), n = Object.entries(m.notes).find(([l]) => same(l, lang))?.[1] ?? m.notes[m.lang], out = [];
  out.push({ h: 1, t: n?.title || m.title || w.transcript }, { t: day(m.started, lang), soft: true }, { t: `${w.people}: ${people.map((p) => p.name).join(", ")}`, soft: true });
  if (what === "notes" && n) {
    out.push({ h: 2, t: w.summary }, { t: n.summary });
    for (const k of ["points", "decisions"]) if (n[k].length) out.push({ h: 2, t: w[k] }, ...n[k].map((t) => ({ dot: true, t })));
    if (tasks.length) out.push({ h: 2, t: w.tasks }, ...tasks.map((t) => { const code = Object.keys(t.text).find((c) => same(c, lang)); return { box: t.done, t: `${t.who ? `${t.who}: ` : ""}${t.text[code] ?? Object.values(t.text)[0]}${t.due ? ` (${w.by} ${day(Date.parse(t.due), lang)})` : ""}` }; }));
    if (n.questions.length) out.push({ h: 2, t: w.questions }, ...n.questions.map((t) => ({ dot: true, t })));
  } else for (const l of lines) { const { text, original } = inLanguage(l, lang); out.push({ said: l.name, at: since(l.at - m.started), t: text, original, from: l.lang }); }
  return out;
}
export function asText(what, data, lang) {
  return `\ufeff${parts(what, data, lang).map((p) => (p.h === 1 ? `${p.t}\n${"=".repeat(Math.min(60, p.t.length))}` : p.h ? `\n${p.t}\n${"-".repeat(Math.min(60, p.t.length))}` : p.said ? `\n[${p.at}] ${p.said}: ${p.t}${p.original ? `\n    ${p.original}` : ""}` : p.dot ? `- ${p.t}` : "box" in p ? `[${p.box ? "x" : " "}] ${p.t}` : p.t)).join("\n")}\n`;
}
export function asWord(what, data, lang) {
  const right = rtl(lang), base = { bidirectional: right, alignment: AlignmentType.START };
  const run = (text, o = {}) => new TextRun({ text, rightToLeft: rtl(o.lang ?? lang), ...o, lang: undefined });
  const children = parts(what, data, lang).map((p) =>
    p.h ? new Paragraph({ ...base, heading: p.h === 1 ? HeadingLevel.TITLE : HeadingLevel.HEADING_2, spacing: { before: p.h === 1 ? 0 : 320, after: 100 }, children: [run(p.t)] })
    : p.said ? new Paragraph({ ...base, spacing: { after: 140 }, children: [run(`${p.said} `, { bold: true }), run(`${p.at}  `, { color: "7A6CA0", size: 18 }), run(p.t), ...(p.original ? [run(p.original, { break: 1, color: "7A6CA0", size: 20, lang: p.from })] : [])] })
    : p.dot ? new Paragraph({ ...base, bullet: { level: 0 }, spacing: { after: 60 }, children: [run(p.t)] })
    : "box" in p ? new Paragraph({ ...base, spacing: { after: 60 }, children: [run(`${p.box ? "☑" : "☐"} ${p.t}`)] })
    : new Paragraph({ ...base, spacing: { after: 60 }, children: [run(p.t, p.soft ? { color: "7A6CA0" } : {})] }));
  const font = "Calibri";
  return Packer.toBuffer(new Document({
    creator: "Linya", title: data.meeting.title,
    styles: { default: { document: { run: { font, size: 23 } }, title: { run: { font, size: 44, bold: true, color: "3A0F8A" } }, heading2: { run: { font, size: 28, bold: true, color: "5B21C8" } } } },
    sections: [{ children }],
  }));
}
