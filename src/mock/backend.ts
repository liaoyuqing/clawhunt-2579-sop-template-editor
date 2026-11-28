// In-process mock backend. Every function here is the single source of truth
// for the fake API; the MSW handlers in ./handlers.ts are thin wrappers, and
// the API client in ../api/sop.ts falls back to these functions when the
// service worker is unavailable (for example in a plain preview build).

import type {
  DryRunResult,
  LintIssue,
  LintResult,
  SopTemplate,
  TemplateDiff,
  TemplateRecord,
  TriggerConfig,
} from "../types/sop";
import {
  businessObjects,
  eventCatalog,
  namedQueries,
  ORG_ID,
  publishedTemplate,
  SITE_ID,
  TEMPLATE_ID,
  workingTemplate,
} from "./fixtures";
import { diffSteps } from "../lib/template-diff";
import { lintTemplate, normalizeTemplate } from "../lib/sop-json";

const CREATED_AT = "2026-11-02T09:14:00+08:00";
const UPDATED_AT = "2026-11-26T18:40:00+08:00";

/** Extra rules that only the server side lint knows about. */
const SNOWFLAKE_CATEGORIES = new Set(["会员运营", "空间运营", "资源对接", "招商", "知识库"]);

function serverOnlyLint(template: SopTemplate): LintResult {
  const errors: LintIssue[] = [];
  const warnings: LintIssue[] = [];
  if (template.meta.category && !SNOWFLAKE_CATEGORIES.has(template.meta.category)) {
    warnings.push({
      path: "meta.category",
      code: "CATEGORY_UNKNOWN",
      message: `分类「${template.meta.category}」不在平台登记的模板分类中`,
    });
  }
  if (!template.schema_version || template.schema_version !== "sop.template/1.0") {
    errors.push({
      path: "schema_version",
      code: "SCHEMA_VERSION_UNSUPPORTED",
      message: `schema_version 必须是 sop.template/1.0，当前为「${template.schema_version || "空"}」`,
    });
  }
  const totalMinutes = template.steps.reduce((sum, step) => sum + (step.estimated_minutes || 0), 0);
  if (totalMinutes > 480) {
    warnings.push({
      path: "steps",
      code: "STEPS_TOTAL_TOO_LONG",
      message: `全部步骤合计 ${totalMinutes} 分钟，超过单个执行单 480 分钟的建议上限`,
    });
  }
  return { errors, warnings };
}

/** Server side sop-lint: merges structural lint with server-only rules. */
export function runServerLint(raw: unknown): LintResult {
  const normalizeIssues: LintIssue[] = [];
  const template = normalizeTemplate(raw, normalizeIssues);
  const client = lintTemplate(template);
  const server = serverOnlyLint(template);
  return {
    errors: [...normalizeIssues, ...client.errors, ...server.errors],
    warnings: [...client.warnings, ...server.warnings],
  };
}

export function getEventCatalog() {
  return { items: eventCatalog };
}

export function getBusinessObjects() {
  return { items: businessObjects };
}

export function getNamedQueries() {
  return { items: namedQueries };
}

let currentVersion = 2;

export function getTemplateRecord(): TemplateRecord {
  return {
    id: TEMPLATE_ID,
    org_id: ORG_ID,
    site_id: SITE_ID,
    created_at: CREATED_AT,
    created_by: "运营管理员",
    updated_at: UPDATED_AT,
    deleted_at: null,
    published_version: 1,
    template: workingTemplate,
  };
}

export function getPublishedTemplate(): { published_version: number; template: SopTemplate } {
  return { published_version: 1, template: publishedTemplate };
}

export function getDiff(template: SopTemplate): TemplateDiff {
  const diff = diffSteps(publishedTemplate.steps, template.steps);
  return { ...diff, from_version: 1, to_version: currentVersion };
}

export function computeDryRun(trigger: TriggerConfig): DryRunResult {
  // Deterministic pseudo-random sizing so the preview is stable across reloads.
  const seedSource =
    trigger.kind === "event"
      ? `${trigger.event.event_type}|${trigger.event.object_path}|${trigger.event.conditions.length}`
      : trigger.kind === "schedule"
        ? `${trigger.schedule.cron}|${trigger.schedule.named_query}|${trigger.schedule.dedupe_window_sec}`
        : `manual|${trigger.manual.allow_target_selection}`;
  let hash = 0;
  for (let i = 0; i < seedSource.length; i += 1) {
    hash = (hash * 31 + seedSource.charCodeAt(i)) % 100000;
  }
  const base = trigger.kind === "manual" ? 1 : 24 + (hash % 96);
  const dedupeShrink =
    trigger.kind === "schedule" && trigger.schedule.dedupe_window_sec > 0
      ? Math.max(1, Math.round(base * 0.25))
      : 0;
  const matched = Math.max(1, base - dedupeShrink);
  const sampleSize = Math.min(5, matched);
  const sample = Array.from({ length: sampleSize }, (_, index) => ({
    object_id: `obj-${(hash + index * 37) % 9000 + 1000}`,
    label: `样本对象 ${index + 1}`,
    matched_rule:
      trigger.kind === "event"
        ? trigger.event.conditions.length
          ? `${trigger.event.conditions.length} 个条件全部命中`
          : "事件匹配，无附加条件"
        : trigger.kind === "schedule"
          ? `命名查询 ${trigger.schedule.named_query || "（全量）"} 命中`
          : "手动指定对象",
  }));
  return {
    matched_count: matched,
    resolved_filter: seedSource,
    sample,
    generated_at: new Date("2026-11-28T20:40:00+08:00").toISOString(),
  };
}

export interface PublishPayload {
  release_notes: string;
  template: SopTemplate;
}

export function publishTemplate(payload: PublishPayload) {
  currentVersion += 1;
  return {
    ok: true,
    template_id: TEMPLATE_ID,
    published_version: currentVersion,
    release_notes: payload.release_notes,
    published_at: "2026-11-28T21:00:00+08:00",
    step_count: payload.template.steps.length,
  };
}
