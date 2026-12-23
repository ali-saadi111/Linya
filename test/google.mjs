// Stands in for Google in the tests. Answers in the same streaming format and remembers what it was asked.
import http from "node:http";
export const asked = [];
export const behave = { answer: null, delay: 500, status: {},
  notes: (q) => /^Translate/.test(q.rules) ? ((n) => ({ ...n, title: `~${n.title}`, summary: `~${n.summary}`, tasks: n.tasks.map((t) => ({ ...t, what: `~${t.what}` })) }))(JSON.parse(q.text))
    : { title: "Trip to the sea", summary: "They planned a trip.", points: ["The date", "The price"], decisions: ["They go on Friday."], tasks: [{ what: "Book the bus", who: "Ali", due: "2027-01-08" }, { what: "Call the hotel", who: "Ola", due: "soon" }], questions: ["Who drives?"] } };
export const google = http.createServer(async (req, res) => {
  const parts = []; for await (const p of req) parts.push(p);
  const body = JSON.parse(Buffer.concat(parts)), model = req.url.match(/models\/([\w.-]+):/)[1], p = body.contents[0].parts;
  const audio = p.find((x) => x.inlineData), sound = audio ? (Buffer.from(audio.inlineData.data, "base64").length - 44) / 32000 : 0;
  const q = { model, sound: +sound.toFixed(2), text: p[0].text, json: body.generationConfig.responseMimeType === "application/json", rules: body.systemInstruction.parts[0].text, thinking: body.generationConfig.thinkingConfig?.thinkingLevel, at: Date.now(), key: req.headers["x-goog-api-key"] };
  asked.push(q);
  const bad = behave.status[model];
  if (bad) { res.writeHead(bad[0]); return res.end(JSON.stringify({ error: { message: bad[1] } })); }
  if (q.thinking === "minimal" && model === "gemini-3.8-flash") { res.writeHead(400); return res.end(JSON.stringify({ error: { message: "Thinking level minimal is not supported for this model." } })); }
  let gone = false; res.on("close", () => { gone = !res.writableEnded; if (gone) q.stopped = true; });
  await new Promise((r) => setTimeout(r, behave.delay));
  if (gone) return;
  const a = behave.answer?.(q) ?? { heard: `usłyszane ${q.sound}`, means: `meaning of ${q.sound} seconds`, done: "yes" };
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  const n = (q.rules.match(/^MEANS \d:/gm) ?? []).length; // one language, several, or none
  const all = q.json ? JSON.stringify(behave.notes(q)) : `HEARD: ${a.heard}\n${n ? Array.from({ length: n }, (_, i) => ((l) => `MEANS ${i + 1}: ${a.by?.(l) ?? `${a.means} [${l}]`}\n`)(q.rules.match(new RegExp(`^MEANS ${i + 1}: the translation in (.+)$`, "m"))[1])).join("") : /^MEANS:/m.test(q.rules) ? `MEANS: ${a.by?.(q.rules.match(/^MEANS: the translation in (.+)$/m)[1]) ?? a.means}\n` : ""}DONE: ${a.done}`;
  for (let i = 0; i < all.length; i += 14) { res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: all.slice(i, i + 14) }] } }] })}\r\n\r\n`); await new Promise((r) => setTimeout(r, 15)); }
  res.end();
});
