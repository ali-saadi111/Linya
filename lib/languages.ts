// code, English name, its own name, its flag in public/flags, other words people search for
const table: [string, string, string, string, string?][] = [
  ["en","English","English","gb","british american"],
  ["ar","Arabic","العربية","arab","arabi fusha standard"],
  ["ar-LB","Arabic (Lebanese)","العربية (لبناني)","lb","lebanon levantine arabi"],
  ["ar-SY","Arabic (Syrian)","العربية (سوري)","sy","syria levantine arabi"],
  ["ar-EG","Arabic (Egyptian)","العربية (مصري)","eg","egypt masri arabi"],
  ["ar-SA","Arabic (Gulf)","العربية (خليجي)","sa","saudi emirates uae kuwait qatar khaleeji arabi"],
  ["ar-IQ","Arabic (Iraqi)","العربية (عراقي)","iq","iraq arabi"],
  ["ar-MA","Arabic (Moroccan)","العربية (دارجة)","ma","morocco darija arabi"],
  ["fil","Filipino","Filipino","ph","tagalog pilipino philippines pinoy"],
  ["fr","French","Français","fr","francais france"],
  ["es","Spanish","Español","es","mexico espanol castellano"],
  ["af","Afrikaans","Afrikaans","za","south africa"],
  ["ak","Akan","Akan","gh","twi ghana"],
  ["sq","Albanian","Shqip","al"],
  ["am","Amharic","አማርኛ","et","ethiopia ethiopian"],
  ["hy","Armenian","Հայերեն","am"],
  ["az","Azerbaijani","Azərbaycan","az"],
  ["eu","Basque","Euskara","es-pv"],
  ["be","Belarusian","Беларуская","by"],
  ["bn","Bengali","বাংলা","bd","bangla bangladesh"],
  ["bg","Bulgarian","Български","bg"],
  ["my","Burmese","မြန်မာ","mm","myanmar"],
  ["ca","Catalan","Català","es-ct","catalonia"],
  ["zh-Hans","Chinese (Simplified)","简体中文","cn","mandarin china"],
  ["zh-Hant","Chinese (Traditional)","繁體中文","tw","mandarin cantonese taiwan hong kong"],
  ["hr","Croatian","Hrvatski","hr"],
  ["cs","Czech","Čeština","cz"],
  ["da","Danish","Dansk","dk"],
  ["nl","Dutch","Nederlands","nl","flemish holland"],
  ["et","Estonian","Eesti","ee"],
  ["fi","Finnish","Suomi","fi"],
  ["gl","Galician","Galego","es-ga"],
  ["ka","Georgian","ქართული","ge"],
  ["de","German","Deutsch","de","austria swiss"],
  ["el","Greek","Ελληνικά","gr","greece"],
  ["gu","Gujarati","ગુજરાતી","in"],
  ["ha","Hausa","Hausa","ng","nigeria"],
  ["hi","Hindi","हिन्दी","in","india indian"],
  ["hu","Hungarian","Magyar","hu"],
  ["is","Icelandic","Íslenska","is"],
  ["id","Indonesian","Bahasa Indonesia","id","indonesia bahasa"],
  ["it","Italian","Italiano","it"],
  ["ja","Japanese","日本語","jp","japan nihongo"],
  ["jv","Javanese","Basa Jawa","id"],
  ["kn","Kannada","ಕನ್ನಡ","in"],
  ["kk","Kazakh","Қазақ тілі","kz"],
  ["km","Khmer","ខ្មែរ","kh","cambodia"],
  ["rw","Kinyarwanda","Ikinyarwanda","rw","rwanda"],
  ["ko","Korean","한국어","kr","korea hangul"],
  ["lo","Lao","ລາວ","la"],
  ["lv","Latvian","Latviešu","lv"],
  ["lt","Lithuanian","Lietuvių","lt"],
  ["mk","Macedonian","Македонски","mk"],
  ["ms","Malay","Bahasa Melayu","my","malaysia"],
  ["ml","Malayalam","മലയാളം","in"],
  ["mr","Marathi","मराठी","in"],
  ["mn","Mongolian","Монгол","mn"],
  ["ne","Nepali","नेपाली","np","nepal"],
  ["nb","Norwegian","Norsk","no","bokmal"],
  ["fa","Persian","فارسی","ir","farsi iran dari"],
  ["pl","Polish","Polski","pl","poland polska"],
  ["pt-BR","Portuguese (Brazil)","Português (Brasil)","br","brasil"],
  ["pt-PT","Portuguese (Portugal)","Português (Portugal)","pt"],
  ["pa","Punjabi","ਪੰਜਾਬੀ","in"],
  ["ro","Romanian","Română","ro"],
  ["ru","Russian","Русский","ru"],
  ["sr","Serbian","Српски","rs"],
  ["sd","Sindhi","سنڌي","pk"],
  ["si","Sinhala","සිංහල","lk","sri lanka"],
  ["sk","Slovak","Slovenčina","sk"],
  ["sl","Slovenian","Slovenščina","si"],
  ["su","Sundanese","Basa Sunda","id"],
  ["sw","Swahili","Kiswahili","tz","kenya tanzania"],
  ["sv","Swedish","Svenska","se"],
  ["ta","Tamil","தமிழ்","in","sri lanka india"],
  ["te","Telugu","తెలుగు","in"],
  ["th","Thai","ไทย","th","thailand"],
  ["tr","Turkish","Türkçe","tr","turkey turkiye"],
  ["uk","Ukrainian","Українська","ua","ukraine"],
  ["ur","Urdu","اردو","pk","pakistan"],
  ["uz","Uzbek","O‘zbek","uz"],
  ["vi","Vietnamese","Tiếng Việt","vn","vietnam"],
  ["zu","Zulu","IsiZulu","za","south africa"],
];
export type Language = { code: string; name: string; own: string; flag: string; also: string };
export const languages: Language[] = table.map(([code, name, own, flag, also = ""]) => ({ code, name, own, flag, also })).sort((a, b) => a.name.localeCompare(b.name));
/** Shown first to people whose browser gives no hint. */
export const popular = ["en", "pl", "ar", "fil", "es", "fr", "uk", "de"];

export const findLanguage = (code: string) => languages.find((l) => l.code.toLowerCase() === code.toLowerCase());
export function languageName(code: string) {
  const known = findLanguage(code);
  if (known) return known.name;
  try { return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code; } catch { return code; }
}
export const sameLanguage = (a: string, b: string) => !!a && a.split("-")[0].toLowerCase() === b.split("-")[0].toLowerCase();

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
/** Finds a language by its English name, its own name, or a related word such as "tagalog" or "farsi". */
export function searchLanguages(query: string, among = languages) {
  const q = plain(query.trim());
  if (!q) return among;
  const rank = (l: Language) => [l.name, l.own].some((n) => plain(n).startsWith(q)) ? 0 : [l.name, l.own].some((n) => plain(n).includes(q)) ? 1 : l.also.split(" ").some((w) => w.startsWith(q)) || l.also.includes(q) ? 2 : 3;
  return among.map((l) => [rank(l), l] as const).filter(([r]) => r < 3).sort((a, b) => a[0] - b[0]).map(([, l]) => l);
}
/** What this browser is set to, as one of our languages. */
export function browserLanguages(): string[] {
  return [...new Set((navigator.languages ?? [navigator.language]).map((n) => (n.startsWith("tl") ? "fil" : /^zh-(TW|HK|Hant)/i.test(n) ? "zh-Hant" : /^no\b/.test(n) ? "nb" : (findLanguage(n) ?? languages.find((l) => sameLanguage(l.code, n)))?.code)).filter((c): c is string => !!c))];
}
