import { describe, expect, it } from "vitest";
import { applyDecisions, computeDiff, hunkContext, type Decision } from "@/lib/diff/hunks";

const ORIGINAL =
  "The results shows a significant effect (Smith, 2020). However the sample was small.\n\nFurther research are needed. This is final.";
const EDITED =
  "The results show a significant effect (Smith, 2020). However, the sample was small.\n\nFurther research is needed. This is final.";

function all(hunks: { id: number }[], d: Decision) {
  return Object.fromEntries(hunks.map((h) => [h.id, d]));
}

describe("computeDiff", () => {
  for (const g of ["word", "sentence"] as const) {
    it(`round-trips both texts at ${g} granularity`, () => {
      const r = computeDiff(ORIGINAL, EDITED, g, "en");
      expect(applyDecisions(r.segments, all(r.hunks, "accepted"))).toBe(EDITED);
      expect(applyDecisions(r.segments, all(r.hunks, "rejected"))).toBe(ORIGINAL);
      expect(applyDecisions(r.segments, {})).toBe(ORIGINAL);
    });
  }

  it("produces fine-grained word hunks", () => {
    const r = computeDiff(ORIGINAL, EDITED, "word", "en");
    expect(r.hunks.map((h) => [h.original, h.edited])).toEqual([
      ["shows", "show"],
      ["", ","],
      ["are", "is"],
    ]);
    expect(r.stats).toMatchObject({ added: 1, modified: 2, removed: 0 });
  });

  it("produces sentence-level hunks", () => {
    const r = computeDiff(ORIGINAL, EDITED, "sentence", "en");
    expect(r.hunks.length).toBe(3);
    expect(r.hunks[0].original).toContain("results shows");
    expect(r.hunks[0].edited).toContain("results show");
  });

  it("supports partial acceptance", () => {
    const r = computeDiff(ORIGINAL, EDITED, "word", "en");
    const merged = applyDecisions(r.segments, { 0: "accepted", 1: "rejected", 2: "accepted" });
    expect(merged).toBe(
      "The results show a significant effect (Smith, 2020). However the sample was small.\n\nFurther research is needed. This is final.",
    );
  });

  it("merges a rewritten phrase into one hunk", () => {
    const r = computeDiff("We did the big old test today.", "We ran a small new test today.", "word", "en");
    expect(r.hunks.length).toBe(1);
    expect(r.hunks[0]).toMatchObject({ kind: "modified", original: "did the big old", edited: "ran a small new" });
  });

  it("classifies removals and gives context", () => {
    const r = computeDiff("This is very clearly important.", "This is important.", "word", "en");
    expect(r.hunks[0].kind).toBe("removed");
    const ctx = hunkContext(r.segments, 0);
    expect(ctx.before).toContain("This is");
    expect(ctx.after).toContain("important");
  });

  it("handles identical and empty texts", () => {
    expect(computeDiff("Same.", "Same.", "word", "en").hunks).toHaveLength(0);
    const r = computeDiff("", "New text.", "word", "en");
    expect(r.hunks[0].kind).toBe("added");
  });
});
