// AC4: exporting and re-importing a template yields identical content.
// The three fixtures below cover Chinese text, an empty steps array and null
// optional values, which are the shapes most likely to break a naive
// JSON.parse(JSON.stringify(...)) round trip.

import { describe, expect, it } from "vitest";
import {
  exportFileName,
  importTemplateText,
  lintTemplate,
  roundTrip,
  serializeTemplate,
  toExportDocument,
} from "../src/lib/sop-json";
import { publishedTemplate, workingTemplate, brokenTemplateJson } from "../src/mock/fixtures";
import { stringifyStable } from "../src/lib/stable-json";
import type { SopTemplate } from "../src/types/sop";

const emptySteps: SopTemplate = {
  schema_version: "sop.template/1.0",
  meta: {
    key: "empty_skeleton",
    name: "空白骨架",
    category: "会员运营",
    owner_role: "会员运营专员",
    description: "",
  },
  trigger: {
    kind: "manual",
    event: { event_type: "", object_path: "", conditions: [] },
    schedule: {
      preset: "custom",
      daily_time: "09:00",
      weekly_days: [],
      weekly_time: "09:00",
      monthly_day: 1,
      monthly_time: "09:00",
      custom_cron: "0 9 * * *",
      cron: "0 9 * * *",
      named_query: "",
      dedupe_window_sec: 0,
    },
    manual: { allow_target_selection: false, note: "" },
  },
  steps: [
    {
      seq: 1,
      step_key: "single_step",
      title: "唯一一步",
      assignee_role: "会员运营专员",
      estimated_minutes: 5,
      outputs: [],
      description: "",
    },
  ],
  output_schema: {},
};

const nullOptionals: SopTemplate = {
  schema_version: "sop.template/1.0",
  meta: {
    key: "nullable_meta",
    name: "含空值模板",
    category: "资源对接",
    owner_role: "",
    description: "可选字段留空时不写 null，而是空串；数值字段保留 0",
  },
  trigger: {
    kind: "event",
    event: {
      event_type: "resource.request_submitted",
      object_path: "resource_request",
      conditions: [
        { path: "resource_request.priority", operator: "eq", value: "高" },
        { path: "resource_request.id", operator: "exists", value: null },
      ],
    },
    schedule: {
      preset: "daily",
      daily_time: "09:00",
      weekly_days: [],
      weekly_time: "09:00",
      monthly_day: 1,
      monthly_time: "09:00",
      custom_cron: "",
      cron: "0 9 * * *",
      named_query: "",
      dedupe_window_sec: 0,
    },
    manual: { allow_target_selection: true, note: "" },
  },
  steps: [
    {
      seq: 1,
      step_key: "triage",
      title: "需求分诊",
      assignee_role: "资源对接经理",
      estimated_minutes: 0,
      outputs: [],
      description: "",
    },
  ],
  output_schema: {},
};

describe("AC4 - export then import keeps the template identical", () => {
  it.each([
    ["含中文与多步骤的已发布模板", publishedTemplate],
    ["编辑器中的改动版本", workingTemplate],
    ["含 null 与空串可选字段的模板", nullOptionals],
    ["outputs 为空数组的步骤", emptySteps],
  ])("%s 往返一致", (_label, template) => {
    const result = roundTrip(template as SopTemplate);
    expect(result.identical).toBe(true);
    expect(result.outcome.ok).toBe(true);
    expect(result.outcome.errors).toEqual([]);
    // Structural equality, not just string equality of the serialised form.
    expect(toExportDocument(result.reparsed)).toEqual(toExportDocument(template as SopTemplate));
  });

  it("is byte stable across two consecutive exports", () => {
    const first = serializeTemplate(workingTemplate);
    const second = serializeTemplate(roundTrip(workingTemplate).reparsed);
    expect(second).toBe(first);
  });

  it("emits the documented top level key order", () => {
    const keys = Object.keys(JSON.parse(serializeTemplate(publishedTemplate)));
    expect(keys).toEqual(["meta", "output_schema", "schema_version", "steps", "trigger"]);
  });

  it("keeps step order sorted by seq even when the editor list is unsorted", () => {
    const shuffled: SopTemplate = {
      ...workingTemplate,
      steps: [...workingTemplate.steps].reverse(),
    };
    const doc = JSON.parse(serializeTemplate(shuffled)) as { steps: Array<{ seq: number }> };
    expect(doc.steps.map((s) => s.seq)).toEqual([1, 2, 3, 4, 6]);
  });

  it("builds the export file name from the template key and version", () => {
    expect(exportFileName(publishedTemplate, 3)).toBe("sop-member_onboarding-v3.json");
    expect(exportFileName(publishedTemplate, null)).toBe("sop-member_onboarding-v0.json");
  });
});

describe("import validation", () => {
  it("reports a readable parse error for a non JSON payload", () => {
    const outcome = importTemplateText("{ this is not json }");
    expect(outcome.ok).toBe(false);
    expect(outcome.parse_error).toContain("不是合法的 JSON");
    expect(outcome.errors[0].code).toBe("JSON_PARSE_ERROR");
  });

  it("collects every problem in the broken fixture instead of stopping at the first", () => {
    const outcome = importTemplateText(JSON.stringify(brokenTemplateJson));
    const codes = outcome.errors.map((e) => e.code);
    expect(outcome.ok).toBe(false);
    expect(codes).toEqual(
      expect.arrayContaining([
        "META_KEY_FORMAT",
        "META_NAME_EMPTY",
        "TRIGGER_KIND_INVALID",
        "STEP_SEQ_DUPLICATE",
        "STEP_KEY_DUPLICATE",
        "STEP_TITLE_EMPTY",
        "STEP_ASSIGNEE_EMPTY",
      ]),
    );
    expect(outcome.errors.length).toBeGreaterThanOrEqual(10);
    expect(outcome.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it("rejects a schedule trigger whose cron is malformed", () => {
    const brokenCron = {
      ...publishedTemplate,
      trigger: {
        ...publishedTemplate.trigger,
        kind: "schedule",
        schedule: { ...publishedTemplate.trigger.schedule, preset: "custom", cron: "30 10 * *" },
      },
    };
    const result = lintTemplate(brokenCron as SopTemplate);
    const issue = result.errors.find((e) => e.code === "CRON_INVALID");
    expect(issue?.path).toBe("trigger.schedule.cron");
    expect(issue?.message).toContain("当前 4 段");
  });

  it("flags an unknown trigger kind but still returns a usable template", () => {
    const outcome = importTemplateText(JSON.stringify(brokenTemplateJson));
    expect(outcome.template?.trigger.kind).toBe("manual");
    expect(outcome.errors.some((e) => e.path === "trigger.kind")).toBe(true);
  });

  it("warns about output fields that are not declared in output_schema", () => {
    const result = lintTemplate({
      ...publishedTemplate,
      steps: [{ ...publishedTemplate.steps[0], outputs: ["reception_note", "undeclared_field"] }],
    });
    expect(result.warnings.map((w) => w.code)).toContain("OUTPUT_NOT_DECLARED");
  });
});

describe("stable json", () => {
  it("sorts object keys recursively but keeps array order", () => {
    const text = stringifyStable({ b: 1, a: { d: [3, 1], c: 2 } });
    expect(text).toBe('{\n  "a": {\n    "c": 2,\n    "d": [\n      3,\n      1\n    ]\n  },\n  "b": 1\n}\n');
  });
});
