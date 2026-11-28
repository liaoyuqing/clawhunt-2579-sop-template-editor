// Domain model for the SOP template editor.
// Every entity carries the platform-wide bookkeeping fields (id / org_id / site_id /
// created_at / created_by / updated_at / deleted_at) as required by the workspace convention.

export type TriggerKind = "event" | "schedule" | "manual";

export type ConditionOperator = "eq" | "ne" | "in" | "gte" | "lte" | "exists";

export interface TriggerCondition {
  /** Dot path of the business object field, e.g. "member.level". */
  path: string;
  operator: ConditionOperator;
  /** Scalar for eq/ne/gte/lte, string[] for the "in" operator, null for "exists". */
  value: string | string[] | null;
}

export interface EventTriggerConfig {
  event_type: string;
  object_path: string;
  conditions: TriggerCondition[];
}

export type CronPreset = "daily" | "weekly" | "monthly" | "custom";

export interface ScheduleTriggerConfig {
  preset: CronPreset;
  daily_time: string;      // "HH:mm"
  weekly_days: number[];   // 0 = Sunday .. 6 = Saturday
  weekly_time: string;     // "HH:mm"
  monthly_day: number;     // 1..28
  monthly_time: string;    // "HH:mm"
  custom_cron: string;
  cron: string;            // the resolved 5-field cron expression
  named_query: string;
  /** Dedupe window in seconds; 0 means "no dedupe". */
  dedupe_window_sec: number;
}

export interface ManualTriggerConfig {
  allow_target_selection: boolean;
  note: string;
}

export interface TriggerConfig {
  kind: TriggerKind;
  event: EventTriggerConfig;
  schedule: ScheduleTriggerConfig;
  manual: ManualTriggerConfig;
}

export interface SopStep {
  /** 1-based ordering key inside the template. */
  seq: number;
  step_key: string;
  title: string;
  assignee_role: string;
  estimated_minutes: number;
  /** Output field names produced by this step. */
  outputs: string[];
  description: string;
}

export interface TemplateMeta {
  key: string;
  name: string;
  category: string;
  owner_role: string;
  description: string;
}

export interface SopTemplate {
  schema_version: string;
  meta: TemplateMeta;
  trigger: TriggerConfig;
  steps: SopStep[];
  output_schema: Record<string, string>;
}

export interface TemplateRecord {
  id: string;
  org_id: string;
  site_id: string;
  created_at: string;
  created_by: string;
  updated_at: string;
  deleted_at: string | null;
  /** Published version number, or null while the template has never been published. */
  published_version: number | null;
  template: SopTemplate;
}

export interface StepChange {
  seq: number;
  step_key: string;
  title: string;
  /** Field level changes, only for the "modified" bucket. */
  fields?: FieldChange[];
}

export interface FieldChange {
  field: keyof SopStep;
  label: string;
  before: string;
  after: string;
}

export interface TemplateDiff {
  from_version: number | null;
  to_version: number | null;
  added: StepChange[];
  removed: StepChange[];
  modified: StepChange[];
}

export type LintSeverity = "error" | "warning";

export interface LintIssue {
  /** JSON pointer-ish location, e.g. "steps[2].assignee_role". */
  path: string;
  code: string;
  message: string;
}

export interface LintResult {
  errors: LintIssue[];
  warnings: LintIssue[];
}

export interface EventCatalogItem {
  event_type: string;
  label: string;
  group: string;
  description: string;
}

export interface ObjectField {
  /** Field path relative to the object root. */
  field: string;
  label: string;
  type: "string" | "number" | "boolean" | "enum";
  options?: string[];
}

export interface BusinessObject {
  object: string;
  label: string;
  fields: ObjectField[];
}

export interface NamedQuery {
  key: string;
  label: string;
  description: string;
  sql_summary: string;
}

export interface DryRunResult {
  matched_count: number;
  /** Human readable rendering of the resolved filter, for the preview panel. */
  resolved_filter: string;
  sample: Array<{ object_id: string; label: string; matched_rule: string }>;
  generated_at: string;
}
