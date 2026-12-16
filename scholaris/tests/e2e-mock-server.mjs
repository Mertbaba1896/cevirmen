// Runs the mock Messages API on a fixed port for manual/browser end-to-end checks:
//   node tests/e2e-mock-server.mjs 4010
// then start Scholaris with ANTHROPIC_BASE_URL=http://127.0.0.1:4010 ANTHROPIC_API_KEY=test.
// The "editor" applies a few deterministic corrections so the review UI has real changes to show.
import { documentOf, isReviewer, startMockAnthropic } from "./mock-anthropic.mjs";

const port = Number(process.argv[2] ?? 4010);
const RULES = [
  [/\bstudies shows\b/g, "studies show"],
  [/\bHowever the\b/g, "However, the"],
  [/\bresearch are\b/g, "research is"],
  [/\bIt is important to note that (\w)/g, (_, c) => c.toUpperCase()],
  [/\bvery unique\b/g, "unique"],
  [/\bin order to\b/g, "to"],
];

function mode(body) {
  const m = /Editing mode: ([A-E])/.exec(body.messages[0].content);
  return m ? m[1] : "A";
}

await startMockAnthropic((body) => {
  if (isReviewer(body)) {
    return {
      json: {
        meaning_preserved: "minor_shift",
        findings: [
          { type: "register_shift", severity: "medium", original_excerpt: "It is important to note that", edited_excerpt: "", explanation: "A framing phrase was removed; check that the emphasis was not intended." },
        ],
        scores: { meaning_fidelity: 9, terminology_fidelity: 10, coherence: 9, improvement: 7 },
        overall_comment: "Faithful edit with minor stylistic tightening.",
      },
    };
  }
  const doc = documentOf(body);
  let edited = doc;
  for (const [re, rep] of RULES) edited = edited.replace(re, rep);
  const paragraphs = doc.split(/\n\s*\n/).length;
  const m = mode(body);
  return {
    json: {
      edited_text: edited,
      editing_summary: [
        { category: "grammar", description: "Corrected subject–verb agreement." },
        { category: "punctuation", description: "Added a comma after an introductory connector." },
        { category: "concision", description: "Removed formulaic framing phrases." },
      ],
      preserved_elements: [{ type: "citation", content: "All in-text citations" }],
      potential_issues: [{ severity: "low", description: "The acronym is used without definition.", excerpt: doc.slice(0, 40) }],
      academic_assessment: { clarity: 6, coherence: 7, terminology: 8, argumentation: 6, grammar: 5 },
      structural_analysis:
        m === "C" || m === "E"
          ? {
              overview: "The text moves from claim to evidence but the conclusion is implicit.",
              paragraphs: m === "C" ? Array.from({ length: paragraphs }, (_, i) => ({ paragraph: i + 1, role: i === 0 ? "Claim and context" : "Evidence", topic_sentence: i === 0 ? "clear" : "weak", issues: i === 0 ? [] : ["Topic sentence does not announce the evidence."], recommendation: i === 0 ? "" : "Open with the point the evidence supports." })) : [],
              recommendations: m === "C" ? [{ priority: "medium", recommendation: "Add an explicit concluding paragraph.", rationale: "The argument stops after the evidence." }] : [],
            }
          : { overview: "", paragraphs: [], recommendations: [] },
      substantive_review:
        m === "E"
          ? [{ dimension: "unsupported_conclusion", severity: "medium", excerpt: "", observation: "The generalisation goes beyond the sample described.", recommendation: "Qualify the conclusion or add supporting evidence." }]
          : [],
    },
  };
}, port);
console.log(`mock Messages API on http://127.0.0.1:${port}`);
