// Serialisation, import and structural lint for SOP templates.
//
// Import is a three stage pipeline:
//   1. parseJsonText     - valid JSON, or a hard "not JSON" error
//   2. normalizeTemplate - coerce into the SopTemplate shape, collecting issues
//   3. lintTemplate      - semantic checks (duplicate seq, duplicate step key,
//                          empty assignee, bad cron, broken output reference)
// Every issue from stages 2 and 3 is returned in full; nothing is truncated to
// the first N rows, which is what acceptance item AC3 asks for.

import type {
  LintIssue,
  LintResult,
  SopStep,
  SopTemplate,
  TriggerConfig,
  TriggerKind,
} from "../types/sop";
import { stringifyStable } from "./stable-json";
import { validateCron } from "./cron";

export const SCHEMA_VERSION = "sop.template/1.0";

export const ROOT_KEYS = ["schema_version", "meta", "trigger", "steps", "output_schema"] as const;

const TRIGGER_KINDS: TriggerKind[] = ["event", "schedule", "manual"];

export class JsonParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JsonParseError";
  }
}

/** Stage 1: parse text, raising a readable message for the upload panel. */
export function parseJsonText(text: string): unknown {
  if (!text.trim()) throw new JsonParseError("文件内容为空");
  try {
    return JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new JsonParseError(`不是合法的 JSON：${detail}`);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Coerce an arbitrary object into a TriggerConfig, appending repair notes. */
export function normalizeTrigger(raw: unknown, issues: LintIssue[]): TriggerConfig {
  const fallback: TriggerConfig = {
    kind: "manual",
    event: { event_type: "", object_path: "", conditions: [] },
    schedule: {
      preset: "daily",
      daily_time: "09:00",
      weekly_days: [1],
      weekly_time: "09:00",
      monthly_day: 1,
      monthly_time: "09:00",
      custom_cron: "0 9 * * *",
      cron: "0 9 * * *",
      named_query: "",
      dedupe_window_sec: 0,
    },
    manual: { allow_target_selection: true, note: "" },
  };
  if (!isPlainObject(raw)) {
    issues.push({ path: "trigger", code: "TRIGGER_MISSING", message: "缺少触发配置，已按手动触发处理" });
    return fallback;
  }
  const kindRaw = asString(raw.kind);
  const kind = (TRIGGER_KINDS as string[]).includes(kindRaw) ? (kindRaw as TriggerKind) : "manual";
  if (kind !== kindRaw) {
    issues.push({
      path: "trigger.kind",
      code: "TRIGGER_KIND_INVALID",
      message: `触发方式 "${kindRaw}" 不在 event / schedule / manual 之内，已按 manual 处理`,
    });
  }
  const eventRaw = isPlainObject(raw.event) ? raw.event : {};
  const scheduleRaw = isPlainObject(raw.schedule) ? raw.schedule : {};
  const manualRaw = isPlainObject(raw.manual) ? raw.manual : {};
  const conditionsRaw = Array.isArray(eventRaw.conditions) ? eventRaw.conditions : [];
  return {
    kind,
    event: {
      event_type: asString(eventRaw.event_type),
      object_path: asString(eventRaw.object_path),
      conditions: conditionsRaw.filter(isPlainObject).map((c) => ({
        path: asString(c.path),
        operator: (asString(c.operator, "eq") as TriggerConfig["event"]["conditions"][number]["operator"]),
        value: (Array.isArray(c.value)
          ? c.value.map((v) => String(v))
          : c.value === null || c.value === undefined
            ? null
            : String(c.value)) as TriggerConfig["event"]["conditions"][number]["value"],
      })),
    },
    schedule: {
      preset: (["daily", "weekly", "monthly", "custom"] as string[]).includes(asString(scheduleRaw.preset))
        ? (scheduleRaw.preset as TriggerConfig["schedule"]["preset"])
        : "daily",
      daily_time: asString(scheduleRaw.daily_time, "09:00"),
      weekly_days: Array.isArray(scheduleRaw.weekly_days)
        ? scheduleRaw.weekly_days.filter((d) => typeof d === "number")
        : [1],
      weekly_time: asString(scheduleRaw.weekly_time, "09:00"),
      monthly_day: asNumber(scheduleRaw.monthly_day, 1),
      monthly_time: asString(scheduleRaw.monthly_time, "09:00"),
      custom_cron: asString(scheduleRaw.custom_cron, "0 9 * * *"),
      cron: asString(scheduleRaw.cron, "0 9 * * *"),
      named_query: asString(scheduleRaw.named_query),
      dedupe_window_sec: asNumber(scheduleRaw.dedupe_window_sec, 0),
    },
    manual: {
      allow_target_selection: manualRaw.allow_target_selection !== false,
      note: asString(manualRaw.note),
    },
  };
}

/** Coerce a raw object into a SopTemplate, appending repair issues. */
export function normalizeTemplate(raw: unknown, issues: LintIssue[]): SopTemplate {
  if (!isPlainObject(raw)) {
    issues.push({ path: "", code: "ROOT_NOT_OBJECT", message: "模板根节点必须是对象" });
    return {
      schema_version: SCHEMA_VERSION,
      meta: { key: "", name: "", category: "", owner_role: "", description: "" },
      trigger: normalizeTrigger(null, []),
      steps: [],
      output_schema: {},
    };
  }
  const metaRaw = isPlainObject(raw.meta) ? raw.meta : {};
  if (!isPlainObject(raw.meta)) {
    issues.push({ path: "meta", code: "META_MISSING", message: "缺少 meta 节点" });
  }
  const stepsRaw = Array.isArray(raw.steps) ? raw.steps : [];
  if (!Array.isArray(raw.steps)) {
    issues.push({ path: "steps", code: "STEPS_NOT_ARRAY", message: "steps 必须是数组" });
  }
  const outputRaw = isPlainObject(raw.output_schema) ? raw.output_schema : {};
  const steps: SopStep[] = stepsRaw.filter(isPlainObject).map((s, index) => ({
    seq: asNumber(s.seq, index + 1),
    step_key: asString(s.step_key),
    title: asString(s.title),
    assignee_role: asString(s.assignee_role),
    estimated_minutes: asNumber(s.estimated_minutes, 0),
    outputs: Array.isArray(s.outputs) ? s.outputs.map((o) => String(o)) : [],
    description: asString(s.description),
  }));
  const outputSchema: Record<string, string> = {};
  for (const key of Object.keys(outputRaw).sort()) outputSchema[key] = String(outputRaw[key]);
  return {
    schema_version: asString(raw.schema_version, SCHEMA_VERSION),
    meta: {
      key: asString(metaRaw.key),
      name: asString(metaRaw.name),
      category: asString(metaRaw.category),
      owner_role: asString(metaRaw.owner_role),
      description: asString(metaRaw.description),
    },
    trigger: normalizeTrigger(raw.trigger, issues),
    steps,
    output_schema: outputSchema,
  };
}

/**
 * Stage 3: semantic lint. Returns every issue found - the caller renders the
 * whole list, so the routine must not stop early or cap the output.
 */
export function lintTemplate(template: SopTemplate): LintResult {
  const errors: LintIssue[] = [];
  const warnings: LintIssue[] = [];

  if (!template.meta.key) {
    errors.push({ path: "meta.key", code: "META_KEY_EMPTY", message: "模板标识不能为空" });
  } else if (!/^[a-z][a-z0-9_]*$/.test(template.meta.key)) {
    errors.push({
      path: "meta.key",
      code: "META_KEY_FORMAT",
      message: "模板标识只能使用小写字母、数字与下划线，且以字母开头",
    });
  }
  if (!template.meta.name) {
    errors.push({ path: "meta.name", code: "META_NAME_EMPTY", message: "模板名称不能为空" });
  }
  if (!template.meta.owner_role) {
    warnings.push({ path: "meta.owner_role", code: "META_OWNER_EMPTY", message: "未指定模板负责人角色" });
  }

  if (template.steps.length === 0) {
    errors.push({ path: "steps", code: "STEPS_EMPTY", message: "模板至少需要一个步骤" });
  }
  if (template.steps.length > 50) {
    warnings.push({ path: "steps", code: "STEPS_TOO_MANY", message: "步骤超过 50 个，执行页会分页展示" });
  }

  const seenSeq = new Map<number, number>();
  const seenKey = new Map<string, number>();
  template.steps.forEach((step, index) => {
    const at = `steps[${index}]`;
    if (!Number.isInteger(step.seq) || step.seq < 1) {
      errors.push({ path: `${at}.seq`, code: "STEP_SEQ_INVALID", message: `步骤序号 ${step.seq} 必须是正整数` });
    } else if (seenSeq.has(step.seq)) {
      errors.push({
        path: `${at}.seq`,
        code: "STEP_SEQ_DUPLICATE",
        message: `步骤序号 ${step.seq} 与第 ${(seenSeq.get(step.seq) ?? 0) + 1} 个步骤重复`,
      });
    } else {
      seenSeq.set(step.seq, index);
    }
    if (!step.step_key) {
      errors.push({ path: `${at}.step_key`, code: "STEP_KEY_EMPTY", message: "步骤标识不能为空" });
    } else if (seenKey.has(step.step_key)) {
      errors.push({
        path: `${at}.step_key`,
        code: "STEP_KEY_DUPLICATE",
        message: `步骤标识 "${step.step_key}" 与第 ${(seenKey.get(step.step_key) ?? 0) + 1} 个步骤重复`,
      });
    } else {
      seenKey.set(step.step_key, index);
    }
    if (!step.title) {
      errors.push({ path: `${at}.title`, code: "STEP_TITLE_EMPTY", message: "步骤标题不能为空" });
    }
    if (!step.assignee_role) {
      errors.push({ path: `${at}.assignee_role`, code: "STEP_ASSIGNEE_EMPTY", message: "步骤负责人角色不能为空" });
    }
    if (step.estimated_minutes <= 0) {
      warnings.push({
        path: `${at}.estimated_minutes`,
        code: "STEP_DURATION_UNSET",
        message: "未填写预计时长，执行页将按 0 分钟显示",
      });
    }
    if (step.outputs.length === 0) {
      warnings.push({ path: `${at}.outputs`, code: "STEP_OUTPUT_EMPTY", message: "该步骤没有声明输出字段" });
    }
    for (const field of step.outputs) {
      if (!(field in template.output_schema)) {
        warnings.push({
          path: `${at}.outputs`,
          code: "OUTPUT_NOT_DECLARED",
          message: `输出字段 "${field}" 未在 output_schema 中声明类型`,
        });
      }
    }
  });

  if (template.trigger.kind === "event") {
    if (!template.trigger.event.event_type) {
      errors.push({ path: "trigger.event.event_type", code: "EVENT_TYPE_EMPTY", message: "事件触发必须选择事件类型" });
    }
    if (!template.trigger.event.object_path) {
      errors.push({ path: "trigger.event.object_path", code: "EVENT_OBJECT_EMPTY", message: "事件触发必须指定业务对象路径" });
    }
    template.trigger.event.conditions.forEach((condition, index) => {
      if (!condition.path) {
        errors.push({
          path: `trigger.event.conditions[${index}].path`,
          code: "CONDITION_PATH_EMPTY",
          message: "条件行的对象路径不能为空",
        });
      }
      if (condition.operator === "in" && !Array.isArray(condition.value)) {
        errors.push({
          path: `trigger.event.conditions[${index}].value`,
          code: "CONDITION_IN_NOT_LIST",
          message: "运算符 in 的取值必须是列表",
        });
      }
    });
  }

  if (template.trigger.kind === "schedule") {
    const cronCheck = validateCron(template.trigger.schedule.cron);
    if (!cronCheck.valid) {
      errors.push({ path: "trigger.schedule.cron", code: "CRON_INVALID", message: cronCheck.message });
    }
    if (!template.trigger.schedule.named_query) {
      warnings.push({
        path: "trigger.schedule.named_query",
        code: "NAMED_QUERY_EMPTY",
        message: "未选择命名查询，定时触发将按全量对象执行",
      });
    }
  }

  return { errors, warnings };
}

export interface ImportOutcome {
  ok: boolean;
  template: SopTemplate | null;
  errors: LintIssue[];
  warnings: LintIssue[];
  /** Set when the payload is not JSON at all. */
  parse_error: string | null;
}

/** Full client side import pipeline: parse -> normalise -> lint. */
export function importTemplateText(text: string): ImportOutcome {
  let parsed: unknown;
  try {
    parsed = parseJsonText(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      template: null,
      errors: [{ path: "", code: "JSON_PARSE_ERROR", message }],
      warnings: [],
      parse_error: message,
    };
  }
  const normalizeIssues: LintIssue[] = [];
  const template = normalizeTemplate(parsed, normalizeIssues);
  const linted = lintTemplate(template);
  const errors = [...normalizeIssues, ...linted.errors];
  return {
    ok: errors.length === 0,
    template,
    errors,
    warnings: linted.warnings,
    parse_error: null,
  };
}

/** Build the canonical export payload: fixed key order, steps sorted by seq. */
export function toExportDocument(template: SopTemplate): Record<string, unknown> {
  const steps = [...template.steps]
    .sort((a, b) => a.seq - b.seq)
    .map((s) => ({
      seq: s.seq,
      step_key: s.step_key,
      title: s.title,
      assignee_role: s.assignee_role,
      estimated_minutes: s.estimated_minutes,
      outputs: [...s.outputs],
      description: s.description,
    }));
  return {
    schema_version: template.schema_version,
    meta: {
      key: template.meta.key,
      name: template.meta.name,
      category: template.meta.category,
      owner_role: template.meta.owner_role,
      description: template.meta.description,
    },
    trigger: template.trigger,
    steps,
    output_schema: template.output_schema,
  };
}

/** Stable JSON text for the export file. */
export function serializeTemplate(template: SopTemplate): string {
  return stringifyStable(toExportDocument(template));
}

/** Round trip helper used by the editor and by the AC4 test. */
export function roundTrip(template: SopTemplate): {
  text: string;
  reparsed: SopTemplate;
  outcome: ImportOutcome;
  identical: boolean;
} {
  const text = serializeTemplate(template);
  const outcome = importTemplateText(text);
  const reparsed = outcome.template as SopTemplate;
  const identical = stringifyStable(toExportDocument(reparsed)) === text;
  return { text, reparsed, outcome, identical };
}

export function exportFileName(template: SopTemplate, version: number | null): string {
  const key = template.meta.key || "template";
  return `sop-${key}-v${version ?? 0}.json`;
}
