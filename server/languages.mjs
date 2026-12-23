// What the interpreter is told about each language. Codes match lib/languages.ts.
const special = {
  ar: "Arabic (in whichever dialect fits them; if unsure, simple everyday Arabic)", "ar-LB": "Lebanese Arabic, written in Arabic script", "ar-SY": "Syrian Arabic, written in Arabic script",
  "ar-EG": "Egyptian Arabic, written in Arabic script", "ar-SA": "Gulf Arabic, written in Arabic script", "ar-IQ": "Iraqi Arabic, written in Arabic script", "ar-MA": "Moroccan Darija, written in Arabic script",
  fil: "Filipino (everyday Tagalog, with the English words Filipinos normally mix in)", "zh-Hans": "Mandarin Chinese, in simplified characters", "zh-Hant": "Chinese, in traditional characters",
  "pt-BR": "Brazilian Portuguese", "pt-PT": "European Portuguese", sr: "Serbian", nb: "Norwegian (Bokmål)",
};
const names = new Intl.DisplayNames(["en"], { type: "language" });
export const valid = (c) => typeof c === "string" && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(c);
export const describe = (c) => special[c] ?? names.of(c) ?? c;
export const same = (a, b) => a.split("-")[0] === b.split("-")[0];
