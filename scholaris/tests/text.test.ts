import { describe, expect, it } from "vitest";
import { splitParagraphs, splitSentences, sentencesOf } from "@/lib/text/segment";
import { countSyllables, readability } from "@/lib/text/readability";
import { analyzeRepetition } from "@/lib/text/repetition";
import { extractCitations, extractNumbers, extractQuotations, missingFrom } from "@/lib/text/citations";
import { analyzeTerminology, extractTerms } from "@/lib/text/terminology";
import { analyzeText, detectLanguage } from "@/lib/text/analyze";
import { quickStats } from "@/lib/text/stats";

describe("segmentation", () => {
  it("splits paragraphs on blank lines, else on line breaks", () => {
    expect(splitParagraphs("A one.\n\nB two.\n\n\nC three.").map((p) => p.text)).toEqual(["A one.", "B two.", "C three."]);
    expect(splitParagraphs("Line one.\nLine two.").length).toBe(2);
    const p = splitParagraphs("  First.\n\nSecond.");
    expect(p[0]).toMatchObject({ text: "First.", start: 2 });
  });

  it("handles English abbreviations, initials and citations", () => {
    const s = splitSentences(
      "As Smith et al. (2020) argue, e.g. in Fig. 3, results vary. J. Dewey disagreed. Is this valid? Yes.",
      "en",
    ).map((x) => x.text);
    expect(s).toEqual([
      "As Smith et al. (2020) argue, e.g. in Fig. 3, results vary.",
      "J. Dewey disagreed.",
      "Is this valid?",
      "Yes.",
    ]);
  });

  it("handles German abbreviations and ordinals", () => {
    const s = splitSentences("Dies gilt z.B. für das 19. Jahrhundert. Vgl. dazu S. 12. Der Befund ist klar.", "de").map((x) => x.text);
    expect(s).toEqual(["Dies gilt z.B. für das 19. Jahrhundert.", "Vgl. dazu S. 12.", "Der Befund ist klar."]);
  });

  it("handles Turkish sentences with Turkish capitals", () => {
    const s = splitSentences("Bu çalışma önemlidir. İkinci cümle buradadır. Örn. bkz. Yılmaz (2019). Şimdi bitti.", "tr").map((x) => x.text);
    expect(s).toEqual(["Bu çalışma önemlidir.", "İkinci cümle buradadır.", "Örn. bkz. Yılmaz (2019).", "Şimdi bitti."]);
  });

  it("keeps offsets aligned with the source text", () => {
    const text = "First paragraph here. Second sentence.\n\nNew paragraph.";
    for (const s of sentencesOf(text, "en")) expect(text.slice(s.start, s.end)).toBe(s.text);
  });

  it("counts words, characters and paragraphs", () => {
    expect(quickStats("Hello world.\n\nSecond para — with words.")).toMatchObject({ words: 6, paragraphs: 2 });
  });
});

describe("readability", () => {
  it("counts syllables per language", () => {
    expect(countSyllables("university", "en")).toBeGreaterThanOrEqual(4);
    expect(countSyllables("çalışmaları", "tr")).toBe(5);
    expect(countSyllables("Untersuchung", "de")).toBe(4);
  });
  it("produces language-specific formulas", () => {
    expect(readability("The cat sat on the mat. It was warm.", "en").formula).toBe("Flesch Reading Ease");
    expect(readability("Die Katze sitzt. Es ist warm.", "de").formula).toBe("Flesch–Amstad");
    const tr = readability("Bu bir deneme cümlesidir. Kısa ve açıktır.", "tr");
    expect(tr.formula).toBe("Ateşman");
    expect(tr.score).not.toBeNull();
  });
  it("scores complex prose lower than simple prose", () => {
    const simple = readability("The dog ran. The sun was hot. We sat in the shade.", "en").score!;
    const complex = readability(
      "Epistemological considerations regarding institutional legitimacy necessitate comprehensive methodological reconceptualization.",
      "en",
    ).score!;
    expect(simple).toBeGreaterThan(complex);
  });
});

describe("repetition", () => {
  it("detects close repetition, repeated phrases, openers and formulaic connectors", () => {
    const text =
      "Furthermore, the analysis shows significant results. Furthermore, the analysis shows that results are significant. " +
      "Furthermore, analysis of the data confirms the analysis. Moreover, it is important to note the limits.";
    const r = analyzeRepetition(text, "en");
    expect(r.closeRepetitions.some((c) => c.stem.startsWith("analys"))).toBe(true);
    expect(r.repeatedPhrases.some((p) => p.phrase.includes("the analysis shows"))).toBe(true);
    expect(r.repeatedOpeners[0]).toMatchObject({ opener: "furthermore", count: 3 });
    expect(r.formulaic.find((f) => f.phrase === "furthermore")?.count).toBe(3);
    expect(r.score).toBeGreaterThan(0);
  });
  it("ignores protected terms in close repetition", () => {
    const r = analyzeRepetition("Photosynthesis drives growth. Photosynthesis also limits growth.", "en", ["photosynthesis"]);
    expect(r.closeRepetitions.some((c) => c.stem.startsWith("photosynth"))).toBe(false);
  });
});

describe("citations and protected elements", () => {
  it("extracts author–date, narrative, numeric, DOI and URL citations", () => {
    const text =
      "Prior work (Smith & Jones, 2019, p. 4; Lee, 2020a) and Brown et al. (2018) disagree [1], [2–4]. " +
      "Müller und Schmidt (2017) zeigen dies (vgl. Weber, o. J.). See https://example.org/x and 10.1000/xyz123.";
    const c = extractCitations(text);
    const texts = c.map((x) => x.text);
    expect(texts).toContain("(Smith & Jones, 2019, p. 4; Lee, 2020a)");
    expect(c.find((x) => x.kind === "narrative" && x.author === "Brown et al.")?.year).toBe("2018");
    expect(c.find((x) => x.kind === "narrative" && x.author?.startsWith("Müller"))).toBeTruthy();
    expect(texts).toContain("(vgl. Weber, o. J.)");
    expect(texts).toContain("[1]");
    expect(texts).toContain("[2–4]");
    expect(texts).toContain("https://example.org/x");
    expect(texts).toContain("10.1000/xyz123");
  });
  it("extracts MLA-style citations", () => {
    expect(extractCitations("as argued (Said 45–47).").map((c) => c.text)).toContain("(Said 45–47)");
  });
  it("extracts quotations in English, German and Turkish styles", () => {
    expect(extractQuotations("He wrote “the text is a tissue of quotations” and „ein Zitat hier“ and \"plain one\".")).toEqual([
      "the text is a tissue of quotations",
      "ein Zitat hier",
      "plain one",
    ]);
  });
  it("extracts numbers and computes multiset differences", () => {
    const a = extractNumbers("n = 120, p < .05 is wrong; p < 0.05, 45% and 3,5 units in 2019.");
    expect(a).toEqual(expect.arrayContaining(["=120", "<0.05", "45%", "3,5", "2019"]));
    expect(missingFrom(["1", "1", "2"], ["1", "2"])).toEqual(["1"]);
  });
});

describe("terminology", () => {
  it("extracts acronyms with definitions and hyphenated compounds", () => {
    const text =
      "Cognitive behavioural therapy (CBT) is effective. CBT reduces symptoms in long-term follow-up. " +
      "The long term outcomes and long-term effects of CBT differ. We used fMRI and the WHO criteria.";
    const terms = extractTerms(text, "en").map((t) => t.term);
    expect(terms).toContain("CBT");
    expect(terms).toContain("Cognitive behavioural therapy");
    expect(terms).toContain("long-term");
    expect(terms).toContain("fMRI");
    const report = analyzeTerminology(text, "en");
    expect(report.issues.some((i) => i.kind === "variant")).toBe(true);
    expect(report.issues.find((i) => i.kind === "acronym-undefined")?.items).toContain("WHO");
  });
  it("detects acronyms used before their definition and mixed spelling", () => {
    const text = "The GDP rose. Gross domestic product (GDP) is measured yearly. Organisation and organization differ in behaviour and behavior.";
    const issues = analyzeTerminology(text, "en").issues.map((i) => i.kind);
    expect(issues).toContain("acronym-before-definition");
    expect(issues).toContain("spelling-convention");
  });
  it("respects glossary terms", () => {
    expect(extractTerms("Dasein is central.", "en", ["Dasein"])[0]).toMatchObject({ term: "Dasein", source: "glossary" });
  });
});

describe("analysis", () => {
  it("detects language and flags mismatches", () => {
    expect(detectLanguage("Bu çalışma ve bu yöntem için önemli bir katkı sağlamaktadır ve daha fazla veri gerekir.").detected).toBe("tr");
    expect(detectLanguage("Die Untersuchung zeigt, dass die Ergebnisse nicht mit der Theorie übereinstimmen und auch").detected).toBe("de");
    const a = analyzeText("The study shows that the results are not consistent with the theory and this is new.", "de");
    expect(a.languageCheck.matches).toBe(false);
  });
});
