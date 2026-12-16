import type { LanguageId } from "../options";
import { lower, sentencesOf, wordTokens, words } from "./segment";

const STOPWORDS: Record<LanguageId, string> = {
  en: `a about above after again against all also although am an and any are as at be because been before being
    below between both but by can could did do does doing down during each either few for from further had has have
    having he her here hers him his how however i if in into is it its itself just may me might more most must my
    neither no nor not now of off on once only or other our ours out over own same shall she should so some such than
    that the their theirs them then there these they this those through thus to too under until up upon very was we
    were what when where whether which while who whom whose why will with within without would yet you your one two
    its it's can't cannot`,
  de: `aber alle allem allen aller alles als also am an ander andere anderen anders auch auf aus bei beim bin bis
    bist da dabei damit dann das dass dem den denen denn der deren des dessen die dies diese diesem diesen dieser
    dieses doch dort du durch ein eine einem einen einer eines er es etwa euch für gegen hat hatte hatten hier hin
    ich ihm ihn ihr ihre ihrem ihren ihrer im in indem ins ist ja jede jedem jeden jeder jedes jedoch kann kein keine
    können man mehr mit muss nach nicht noch nun nur ob oder ohne sehr sein seine seinem seinen seiner sich sie sind
    so sodass soll sollen sondern sowie über um und uns unter vom von vor wann war waren was weil welche welchem
    welchen welcher welches wenn wer werden wie wieder wir wird wo wurde wurden zu zum zur zwar zwischen`,
  tr: `acaba ama ancak artık aslında az bana bazen bazı belki ben beni benim bile bir biri birkaç birçok bu buna
    bunda bundan bunlar bunları bunu bunun burada çok çünkü da daha de değil diğer diye dolayı en fakat gibi göre
    hem hep hepsi her hiç için ile ise işte kadar ki kim mi mı mu mü nasıl ne neden nerede niçin o olan olarak
    oldu olduğu olduğunu olmak olması olup onlar onu onun öyle sadece siz şey şu şöyle tüm ve veya ya yani yine
    yoksa zaten üzere arasında sonra önce kendi aynı ise bile hem olan olarak ise de da`,
};

const STOP_SETS: Record<LanguageId, Set<string>> = {
  en: new Set(STOPWORDS.en.split(/\s+/).filter(Boolean)),
  de: new Set(STOPWORDS.de.split(/\s+/).filter(Boolean)),
  tr: new Set(STOPWORDS.tr.split(/\s+/).filter(Boolean)),
};

export function isStopword(word: string, lang: LanguageId): boolean {
  return STOP_SETS[lang].has(lower(word, lang));
}

/** Formulaic connectors that become a stylistic problem when overused. */
export const FORMULAIC: Record<LanguageId, string[]> = {
  en: [
    "furthermore", "moreover", "in addition", "additionally", "it is important to note", "it should be noted",
    "it is worth noting", "in conclusion", "in summary", "plays a crucial role", "plays a vital role",
    "plays a pivotal role", "in today's", "delve into", "a testament to", "in the realm of", "navigate the complexities",
    "a myriad of", "shed light on", "underscores the importance", "it is evident that", "needless to say",
  ],
  de: [
    "darüber hinaus", "außerdem", "zudem", "des weiteren", "ferner", "es ist wichtig zu beachten",
    "es sei darauf hingewiesen", "abschließend", "zusammenfassend", "in diesem zusammenhang",
    "spielt eine entscheidende rolle", "spielt eine wichtige rolle", "nicht zuletzt", "im hinblick auf",
  ],
  tr: [
    "ayrıca", "bunun yanı sıra", "buna ek olarak", "öte yandan", "sonuç olarak", "bu bağlamda", "belirtmek gerekir ki",
    "önemli bir rol oynamaktadır", "büyük önem taşımaktadır", "göz önünde bulundurulduğunda", "bu doğrultuda",
    "son olarak", "bununla birlikte", "dikkat çekmektedir",
  ],
};

/** Crude, language-aware stemmer used only to group repeated words. */
export function stem(word: string, lang: LanguageId): string {
  const w = lower(word, lang);
  if (lang === "tr") return w.length > 6 ? w.slice(0, 6) : w; // prefix stemming works well for Turkish
  if (lang === "de") {
    if (w.length > 6) return w.replace(/(ungen|en|er|es|em|e|n|s)$/, "");
    return w;
  }
  if (w.length > 5) {
    if (w.endsWith("ies")) return w.slice(0, -3) + "y";
    return w.replace(/(ing|ed|es|ly|s)$/, "");
  }
  return w;
}

export interface CloseRepetition {
  stem: string;
  forms: string[];
  count: number;
  example: string;
}

export interface RepetitionReport {
  closeRepetitions: CloseRepetition[];
  frequentTerms: { term: string; count: number }[];
  repeatedPhrases: { phrase: string; count: number }[];
  repeatedOpeners: { opener: string; count: number }[];
  formulaic: { phrase: string; count: number }[];
  /** Repetition events per 100 words — compared before/after an edit. */
  score: number;
}

const WINDOW = 30;

export function analyzeRepetition(text: string, lang: LanguageId, ignore: string[] = []): RepetitionReport {
  const ignoreStems = new Set(ignore.flatMap((t) => words(t)).map((w) => stem(w, lang)));
  const tokens = wordTokens(text);
  const content = tokens
    .map((t, idx) => ({ ...t, idx }))
    .filter((t) => t.word.length > 3 && /\p{L}/u.test(t.word) && !isStopword(t.word, lang));

  // 1. Same stem repeated within a short window.
  const close = new Map<string, { forms: Set<string>; count: number; at: number }>();
  const lastSeen = new Map<string, number>();
  for (const t of content) {
    const s = stem(t.word, lang);
    if (ignoreStems.has(s)) continue;
    const prev = lastSeen.get(s);
    if (prev !== undefined && t.idx - prev <= WINDOW) {
      const entry = close.get(s) ?? { forms: new Set<string>(), count: 0, at: tokens[prev].start };
      entry.forms.add(lower(t.word, lang));
      entry.forms.add(lower(tokens[prev].word, lang));
      entry.count++;
      close.set(s, entry);
    }
    lastSeen.set(s, t.idx);
  }
  const closeRepetitions = [...close.entries()]
    .map(([s, e]) => ({
      stem: s,
      forms: [...e.forms],
      count: e.count + 1,
      example: excerpt(text, e.at, 90),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 15);

  // 2. Frequent content terms overall.
  const freq = new Map<string, { form: string; count: number }>();
  for (const t of content) {
    const s = stem(t.word, lang);
    const e = freq.get(s) ?? { form: lower(t.word, lang), count: 0 };
    e.count++;
    freq.set(s, e);
  }
  const minFreq = Math.max(4, Math.ceil(content.length * 0.015));
  const frequentTerms = [...freq.values()]
    .filter((e) => e.count >= minFreq)
    .sort((a, b) => b.count - a.count)
    .slice(0, 12)
    .map((e) => ({ term: e.form, count: e.count }));

  // 3. Repeated n-grams (3–5 words, containing at least two content words).
  const lw = tokens.map((t) => lower(t.word, lang));
  const grams = new Map<string, number>();
  for (let n = 5; n >= 3; n--) {
    for (let i = 0; i + n <= lw.length; i++) {
      const slice = lw.slice(i, i + n);
      if (slice.filter((w) => !STOP_SETS[lang].has(w) && w.length > 2).length < 2) continue;
      if (/\d/.test(slice.join(""))) continue;
      const key = slice.join(" ");
      grams.set(key, (grams.get(key) ?? 0) + 1);
    }
  }
  const repeated = [...grams.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[0].length - a[0].length);
  const repeatedPhrases: { phrase: string; count: number }[] = [];
  for (const [phrase, count] of repeated) {
    if (repeatedPhrases.some((p) => p.phrase.includes(phrase) && p.count >= count)) continue;
    repeatedPhrases.push({ phrase, count });
  }
  repeatedPhrases.sort((a, b) => b.count - a.count);

  // 4. Repeated sentence openers.
  const openers = new Map<string, number>();
  for (const s of sentencesOf(text, lang)) {
    const first = words(s.text).slice(0, 2).map((w) => lower(w, lang));
    if (first.length === 0) continue;
    const key = isStopword(first[0], lang) && first[1] ? first.join(" ") : first[0];
    openers.set(key, (openers.get(key) ?? 0) + 1);
  }
  const repeatedOpeners = [...openers.entries()]
    .filter(([, c]) => c >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([opener, count]) => ({ opener, count }));

  // 5. Formulaic connectors.
  const lowerText = lower(text, lang);
  const formulaic = FORMULAIC[lang]
    .map((phrase) => ({ phrase, count: countPhrase(lowerText, phrase) }))
    .filter((f) => f.count > 0)
    .sort((a, b) => b.count - a.count);

  const events =
    closeRepetitions.reduce((a, c) => a + c.count - 1, 0) +
    repeatedPhrases.slice(0, 30).reduce((a, p) => a + p.count - 1, 0) +
    formulaic.reduce((a, f) => a + Math.max(0, f.count - 1), 0);
  const score = tokens.length ? Math.round((events / tokens.length) * 1000) / 10 : 0;

  return { closeRepetitions, frequentTerms, repeatedPhrases: repeatedPhrases.slice(0, 15), repeatedOpeners, formulaic, score };
}

function countPhrase(haystack: string, phrase: string): number {
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(phrase)}(?![\\p{L}\\p{N}])`, "gu");
  return (haystack.match(re) ?? []).length;
}

export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function excerpt(text: string, at: number, width: number): string {
  const s = Math.max(0, at - 10);
  const chunk = text.slice(s, s + width).replace(/\s+/g, " ").trim();
  return (s > 0 ? "…" : "") + chunk + (s + width < text.length ? "…" : "");
}
