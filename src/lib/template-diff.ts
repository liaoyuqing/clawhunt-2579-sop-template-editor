// Step level diff between the working copy and the last published version.
//
// Buckets are emitted in a fixed order - added, removed, modified - because the
// publish dialog renders them in that order and the AC2 screenshot asserts it.

import type { FieldChange, SopStep, StepChange, TemplateDiff } from "../types/sop";

const FIELD_LABELS: Array<[keyof SopStep, string]> = [
  ["title", "步骤标题"],
  ["assignee_role", "负责人角色"],
  ["estimated_minutes", "预计时长（分钟）"],
  ["outputs", "输出字段"],
  ["description", "步骤说明"],
];

function renderFieldValue(step: SopStep, field: keyof SopStep): string {
  const value = step[field];
  if (Array.isArray(value)) return value.length ? value.join("、") : "（空）";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value;
  return String(value ?? "");
}

function diffStep(before: SopStep, after: SopStep): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const [field, label] of FIELD_LABELS) {
    const a = renderFieldValue(before, field);
    const b = renderFieldValue(after, field);
    if (a !== b) changes.push({ field: field, label: label, before: a, after: b });
  }
  return changes;
}

function toChange(step: SopStep, fields?: FieldChange[]): StepChange {
  const change: StepChange = { seq: step.seq, step_key: step.step_key, title: step.title };
  if (fields && fields.length) change.fields = fields;
  return change;
}

/**
 * Steps are matched by step_key whenever both sides carry one, so inserting a
 * step in the middle renumbers the later steps without reporting them as
 * modified. Steps without a key fall back to matching by seq.
 */
export function diffSteps(previous: SopStep[], current: SopStep[]): TemplateDiff {
  const prevByKey = new Map<string, SopStep>();
  const prevBySeq = new Map<number, SopStep>();
  for (const step of previous) {
    if (step.step_key) prevByKey.set(step.step_key, step);
    prevBySeq.set(step.seq, step);
  }
  const matchedPrev = new Set<SopStep>();
  const currentKeys = new Set(current.map((s) => s.step_key).filter(Boolean));
  const currentSeqs = new Set(current.map((s) => s.seq));

  const added: StepChange[] = [];
  const removed: StepChange[] = [];
  const modified: StepChange[] = [];

  for (const step of current) {
    let before: SopStep | undefined;
    if (step.step_key) {
      before = prevByKey.get(step.step_key);
    } else {
      // A step without a key can only be matched positionally, and only against
      // a previous step that also had no key.
      const candidate = prevBySeq.get(step.seq);
      before = candidate && !candidate.step_key ? candidate : undefined;
    }
    if (!before) {
      added.push(toChange(step));
      continue;
    }
    matchedPrev.add(before);
    const fields = diffStep(before, step);
    if (fields.length) modified.push(toChange(step, fields));
  }

  for (const step of previous) {
    const stillThere = step.step_key ? currentKeys.has(step.step_key) : currentSeqs.has(step.seq);
    if (!stillThere && !matchedPrev.has(step)) removed.push(toChange(step));
  }

  const bySeq = (a: StepChange, b: StepChange) => a.seq - b.seq;
  return {
    from_version: null,
    to_version: null,
    added: added.sort(bySeq),
    removed: removed.sort(bySeq),
    modified: modified.sort(bySeq),
  };
}

export function diffTotals(diff: TemplateDiff): { added: number; removed: number; modified: number; total: number } {
  return {
    added: diff.added.length,
    removed: diff.removed.length,
    modified: diff.modified.length,
    total: diff.added.length + diff.removed.length + diff.modified.length,
  };
}

export function isEmptyDiff(diff: TemplateDiff): boolean {
  return diffTotals(diff).total === 0;
}
