import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// @ts-expect-error — plain ESM helper without type declarations
import { documentOf, isReviewer, startMockAnthropic } from "./mock-anthropic.mjs";
import { resetClient } from "@/lib/ai/claude";
import { closeDb } from "@/lib/db";
import { DEFAULT_PROFILE } from "@/lib/options";
import { runEdit, PipelineError } from "@/lib/pipeline";
import { createDocument, getRun, listRuns, listVersions } from "@/lib/repo";
import type { EditStreamEvent } from "@/lib/types";

type Handler = (body: any) => any;
let handler: Handler = () => ({ json: {} });
let mock: { url: string; requests: any[]; close: () => Promise<void> };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "scholaris-test-"));

const ORIGINAL =
  "Recent studies shows that bilingual children may outperform monolinguals on executive control tasks (Bialystok, 2017). " +
  "However the effect is contested [3]. As Paap et al. (2015) note, “the advantage disappears in larger samples”.\n\n" +
  "In our sample (n = 120), 45% of participants were bilingual. Cognitive control (CC) was measured with the Flanker task.";

const GOOD_EDIT = ORIGINAL.replace("studies shows", "studies show").replace("However the", "However, the");

function editorJson(edited: string, extra: Record<string, unknown> = {}) {
  return {
    edited_text: edited,
    editing_summary: [{ category: "grammar", description: "Fixed subject–verb agreement." }],
    preserved_elements: [{ type: "citation", content: "(Bialystok, 2017)" }],
    potential_issues: [],
    academic_assessment: { clarity: 7, coherence: 7, terminology: 8, argumentation: 6, grammar: 12 },
    structural_analysis: { overview: "", paragraphs: [], recommendations: [] },
    substantive_review: [],
    ...extra,
  };
}

const CLEAN_REVIEW = {
  meaning_preserved: "yes",
  findings: [],
  scores: { meaning_fidelity: 10, terminology_fidelity: 10, coherence: 9, improvement: 6 },
  overall_comment: "Faithful proofreading.",
};

beforeAll(async () => {
  mock = await startMockAnthropic((body: any) => handler(body));
  process.env.ANTHROPIC_BASE_URL = mock.url;
  process.env.ANTHROPIC_API_KEY = "test-key";
  process.env.SCHOLARIS_DB_PATH = path.join(tmp, "test.db");
  resetClient();
});

afterAll(async () => {
  await mock.close();
  closeDb();
  fs.rmSync(tmp, { recursive: true, force: true });
});

beforeEach(() => {
  mock.requests.length = 0;
  process.env.SCHOLARIS_SERVER_FALLBACKS = "true";
});

async function run(text = ORIGINAL, mode: "proofread" | "refine" | "review" = "proofread") {
  const doc = createDocument({ title: "Test", text, profile: { ...DEFAULT_PROFILE, glossary: ["Flanker task"] } });
  const events: EditStreamEvent[] = [];
  const result = await runEdit({ documentId: doc.id, text, mode, profile: { ...DEFAULT_PROFILE, glossary: ["Flanker task"] } }, (e) => events.push(e), "req-test");
  return { doc, events, result };
}

describe("edit pipeline (real SDK against a mock Messages API)", () => {
  it("sends a well-formed, structured, streamed request and stores a passing run", async () => {
    handler = (body) => (isReviewer(body) ? { json: CLEAN_REVIEW } : { json: editorJson(GOOD_EDIT) });
    const { doc, events, result } = await run();

    const [editReq, reviewReq] = mock.requests;
    expect(mock.requests).toHaveLength(2);
    expect(editReq.url).toContain("/v1/messages");
    expect(editReq.body.stream).toBe(true);
    expect(editReq.body.model).toBe("claude-opus-5-5");
    expect(editReq.body.thinking).toEqual({ type: "adaptive" });
    expect(editReq.body.output_config.effort).toBe("medium");
    expect(editReq.body.output_config.format.type).toBe("json_schema");
    expect(editReq.body.output_config.format.schema.required).toContain("edited_text");
    expect(editReq.body.fallbacks).toBe("default");
    expect(String(editReq.headers["anthropic-beta"])).toContain("server-side-fallback-2026-07-01");
    expect(editReq.body.system[0].cache_control).toEqual({ type: "ephemeral" });
    const user = editReq.body.messages[0].content as string;
    expect(documentOf(editReq.body)).toBe(ORIGINAL);
    expect(user).toContain("MODE D — ACADEMIC PROOFREADING");
    expect(user).toContain("(Bialystok, 2017)");
    expect(user).toContain("Paap et al. (2015)");
    expect(user).toContain("the advantage disappears in larger samples");
    expect(user).toContain("Flanker task");
    expect(user).toContain("CC");
    expect(isReviewer(reviewReq.body)).toBe(true);
    expect(reviewReq.body.messages[0].content).toContain("<edited>");

    expect(events.map((e) => (e.type === "stage" ? e.stage : e.type))).toEqual(["analyzing", "editing", "reviewing", "saving"]);
    expect(result.status).toBe("completed");
    expect(result.editedText).toBe(GOOD_EDIT);
    expect(result.result?.academic_assessment.grammar).toBe(10); // clamped
    expect(result.qa?.verdict).toBe("pass");
    expect(result.qa?.checks.find((c) => c.id === "citations")?.status).toBe("ok");
    expect(result.qa?.checks.find((c) => c.id === "quotations")?.status).toBe("ok");

    const versions = listVersions(doc.id);
    expect(versions.map((v) => v.kind).sort()).toEqual(["edited", "import"]);
    expect(getRun(result.id)?.sourceText).toBe(ORIGINAL);
  });

  it("flags an edit that alters a citation, a quotation, numbers and a glossary term", async () => {
    const bad = ORIGINAL.replace("(Bialystok, 2017)", "(Bialystok, 2018)")
      .replace("disappears in larger samples", "vanishes in large samples")
      .replace("45%", "50%")
      .replace("Flanker task", "flanker paradigm");
    handler = (body) => (isReviewer(body) ? { json: CLEAN_REVIEW } : { json: editorJson(bad) });
    const { result } = await run();
    const qa = result.qa!;
    expect(qa.verdict).toBe("flagged");
    const byId = Object.fromEntries(qa.checks.map((c) => [c.id, c]));
    expect(byId.citations.status).toBe("fail");
    expect(byId.citations.items).toEqual(expect.arrayContaining(["missing: (Bialystok, 2017)", "new: (Bialystok, 2018)"]));
    expect(byId.quotations.status).toBe("fail");
    expect(byId.numbers.items).toEqual(expect.arrayContaining(["missing: 45%", "new: 50%"]));
    expect(byId.terminology.status).toBe("fail");
  });

  it("flags meaning changes reported by the independent reviewer", async () => {
    handler = (body) =>
      isReviewer(body)
        ? {
            json: {
              ...CLEAN_REVIEW,
              meaning_preserved: "major_shift",
              findings: [
                { type: "hedging_changed", severity: "high", original_excerpt: "may outperform", edited_excerpt: "outperform", explanation: "Hedge removed." },
              ],
            },
          }
        : { json: editorJson(GOOD_EDIT.replace("may outperform", "outperform")) };
    const { result } = await run();
    expect(result.qa?.verdict).toBe("flagged");
    expect(result.qa?.reviewer?.findings[0].type).toBe("hedging_changed");
  });

  it("retries once on invalid JSON and then succeeds", async () => {
    let calls = 0;
    handler = (body) => {
      if (isReviewer(body)) return { json: CLEAN_REVIEW };
      calls++;
      return calls === 1 ? { text: "{not json" } : { json: editorJson(GOOD_EDIT) };
    };
    const { result } = await run();
    expect(calls).toBe(2);
    expect(result.status).toBe("completed");
  });

  it("records a failed run and surfaces refusals without saving an edit", async () => {
    handler = () => ({ json: {}, stop_reason: "refusal" });
    const doc = createDocument({ title: "Refused", text: ORIGINAL });
    await expect(runEdit({ documentId: doc.id, text: ORIGINAL, mode: "refine", profile: DEFAULT_PROFILE }, () => {}, "r")).rejects.toMatchObject({
      code: "refusal",
    });
    const runs = listRuns(doc.id);
    expect(runs[0]).toMatchObject({ status: "failed" });
    expect(listVersions(doc.id).some((v) => v.kind === "edited")).toBe(false);
  });

  it("maps truncation and API errors to clear messages", async () => {
    handler = () => ({ json: editorJson("x"), stop_reason: "max_tokens" });
    await expect(run()).rejects.toMatchObject({ code: "truncated" });
    handler = () => ({ status: 401, error: { type: "authentication_error", message: "invalid x-api-key" } });
    await expect(run()).rejects.toMatchObject({ code: "not_configured" });
    handler = () => ({ status: 400, error: { type: "invalid_request_error", message: "bad" } });
    await expect(run()).rejects.toMatchObject({ code: "api_error" });
  });

  it("still returns the edit when only the reviewer fails, marking it for review", async () => {
    handler = (body) => (isReviewer(body) ? { status: 400, error: { type: "invalid_request_error", message: "bad" } } : { json: editorJson(GOOD_EDIT) });
    const { result } = await run();
    expect(result.status).toBe("completed");
    expect(result.qa?.reviewerError).toBeTruthy();
    expect(result.qa?.verdict).toBe("review");
  });

  it("can disable server-side fallbacks (plain Messages endpoint)", async () => {
    process.env.SCHOLARIS_SERVER_FALLBACKS = "false";
    handler = (body) => (isReviewer(body) ? { json: CLEAN_REVIEW } : { json: editorJson(GOOD_EDIT) });
    await run();
    expect(mock.requests[0].body.fallbacks).toBeUndefined();
    expect(mock.requests[0].headers["anthropic-beta"]).toBeUndefined();
  });

  it("rejects empty and oversized input before calling the API", async () => {
    const doc = createDocument({ title: "x" });
    await expect(runEdit({ documentId: doc.id, text: "   ", mode: "refine", profile: DEFAULT_PROFILE }, () => {}, "r")).rejects.toBeInstanceOf(PipelineError);
    await expect(
      runEdit({ documentId: doc.id, text: "a".repeat(70000), mode: "refine", profile: DEFAULT_PROFILE }, () => {}, "r"),
    ).rejects.toMatchObject({ code: "too_long" });
    expect(mock.requests).toHaveLength(0);
  });
});
