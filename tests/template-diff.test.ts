import { describe, expect, it } from "vitest";
import { diffSteps, diffTotals, isEmptyDiff } from "../src/lib/template-diff";
import { publishedTemplate, workingTemplate } from "../src/mock/fixtures";

describe("template diff", () => {
  it("buckets the working copy against the published version", () => {
    const diff = diffSteps(publishedTemplate.steps, workingTemplate.steps);
    const totals = diffTotals(diff);
    expect(totals).toEqual({ added: 1, removed: 1, modified: 2, total: 4 });
    expect(diff.added.map((c) => c.step_key)).toEqual(["quarterly_review"]);
    expect(diff.removed.map((c) => c.step_key)).toEqual(["follow_up_30d"]);
  });

  it("reports field level before/after pairs for modified steps", () => {
    const diff = diffSteps(publishedTemplate.steps, workingTemplate.steps);
    const first = diff.modified.find((c) => c.step_key === "welcome_call");
    expect(first?.fields?.map((f) => f.field).sort()).toEqual(["estimated_minutes", "title"]);
    const title = first?.fields?.find((f) => f.field === "title");
    expect(title?.before).toBe("入会当日电话接待");
    expect(title?.after).toContain("两个工作日内完成");
  });

  it("matches by step_key so inserting a step does not mark later ones as modified", () => {
    const inserted = [
      publishedTemplate.steps[0],
      {
        seq: 2,
        step_key: "brand_new",
        title: "新插入的步骤",
        assignee_role: "会员运营专员",
        estimated_minutes: 5,
        outputs: [],
        description: "",
      },
      { ...publishedTemplate.steps[1], seq: 3 },
      { ...publishedTemplate.steps[2], seq: 4 },
      { ...publishedTemplate.steps[3], seq: 5 },
      { ...publishedTemplate.steps[4], seq: 6 },
    ];
    const diff = diffSteps(publishedTemplate.steps, inserted);
    expect(diff.added.map((c) => c.step_key)).toEqual(["brand_new"]);
    expect(diff.removed).toEqual([]);
    // Only the renumbered steps differ, and only in their seq field, which is
    // not part of the compared field set, so they are not "modified".
    expect(diff.modified).toEqual([]);
  });

  it("falls back to matching by seq when step keys are missing", () => {
    const before = [{ ...publishedTemplate.steps[0], step_key: "" }];
    const after = [{ ...publishedTemplate.steps[0], step_key: "", title: "改过的标题" }];
    const diff = diffSteps(before, after);
    expect(diff.modified).toHaveLength(1);
    expect(diff.added).toHaveLength(0);
  });

  it("is empty when nothing changed", () => {
    const diff = diffSteps(workingTemplate.steps, workingTemplate.steps);
    expect(isEmptyDiff(diff)).toBe(true);
    expect(diffTotals(diff).total).toBe(0);
  });

  it("also counts edits that only touch the output field list", () => {
    const after = workingTemplate.steps.map((step) =>
      step.step_key === "profile_enrich" ? { ...step, outputs: ["profile_completeness", "extra"] } : step,
    );
    const diff = diffSteps(workingTemplate.steps, after);
    const change = diff.modified.find((c) => c.step_key === "profile_enrich");
    expect(change?.fields?.[0]).toMatchObject({ field: "outputs", before: "profile_completeness" });
  });
});
