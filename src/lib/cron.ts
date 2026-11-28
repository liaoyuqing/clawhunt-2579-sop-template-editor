// A small 5-field cron builder + validator.
//
// Fields: minute hour day-of-month month day-of-week.
// Supported syntax per field: "*", a single number, "a-b" range, "*/n" step,
// "a-b/n" stepped range, and comma separated lists of those. The day-of-month
// and day-of-week fields additionally accept "?" meaning "no constraint".

export interface CronFieldSpec {
  name: string;
  min: number;
  max: number;
  allowQuestion: boolean;
}

export const CRON_FIELDS: CronFieldSpec[] = [
  { name: "分钟", min: 0, max: 59, allowQuestion: false },
  { name: "小时", min: 0, max: 23, allowQuestion: false },
  { name: "日", min: 1, max: 31, allowQuestion: true },
  { name: "月", min: 1, max: 12, allowQuestion: false },
  { name: "星期", min: 0, max: 6, allowQuestion: true },
];

export const WEEKDAY_LABELS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export interface CronValidation {
  valid: boolean;
  /** Field index (0-4) when the problem is localised, otherwise -1. */
  field_index: number;
  message: string;
}

function validateSegment(segment: string, spec: CronFieldSpec): string | null {
  const [rangePart, stepPart] = segment.split("/");
  let step = 1;
  if (stepPart !== undefined) {
    if (!/^\d+$/.test(stepPart)) return `步长 "${stepPart}" 必须是正整数`;
    step = Number(stepPart);
    if (step < 1) return `步长必须大于 0`;
  }
  const bounds: number[] = [];
  if (rangePart === "*" || rangePart === "?") {
    if (rangePart === "?" && !spec.allowQuestion) return `字段「${spec.name}」不允许使用 ?`;
    if (rangePart === "?" && stepPart !== undefined) return `字段「${spec.name}」的 ? 不能带步长`;
    return null;
  }
  if (stepPart !== undefined && !rangePart.includes("-")) {
    return `步长只能跟在 * 或 a-b 之后`;
  }
  if (rangePart.includes("-")) {
    const parts = rangePart.split("-");
    if (parts.length !== 2) return `区间 "${rangePart}" 格式应为 a-b`;
    for (const p of parts) {
      if (!/^\d+$/.test(p)) return `区间端点 "${p}" 必须是数字`;
      bounds.push(Number(p));
    }
    const [lo, hi] = bounds;
    if (lo < spec.min || lo > spec.max) return `区间起点 ${lo} 超出 ${spec.min}-${spec.max}`;
    if (hi < spec.min || hi > spec.max) return `区间终点 ${hi} 超出 ${spec.min}-${spec.max}`;
    if (lo > hi) return `区间起点 ${lo} 大于终点 ${hi}`;
    return null;
  }
  if (!/^\d+$/.test(rangePart)) return `"${rangePart}" 不是合法取值`;
  const value = Number(rangePart);
  if (value < spec.min || value > spec.max) return `取值 ${value} 超出 ${spec.min}-${spec.max}`;
  return null;
}

export function validateCron(expression: string): CronValidation {
  const trimmed = expression.trim();
  if (!trimmed) return { valid: false, field_index: -1, message: "cron 表达式不能为空" };
  const parts = trimmed.split(/\s+/);
  if (parts.length !== 5) {
    return {
      valid: false,
      field_index: -1,
      message: `cron 需要 5 段（分 时 日 月 周），当前 ${parts.length} 段`,
    };
  }
  for (let i = 0; i < 5; i += 1) {
    const spec = CRON_FIELDS[i];
    const segments = parts[i].split(",");
    if (segments.some((s) => s.length === 0)) {
      return { valid: false, field_index: i, message: `字段「${spec.name}」存在空的列表项` };
    }
    for (const segment of segments) {
      const problem = validateSegment(segment, spec);
      if (problem) return { valid: false, field_index: i, message: `字段「${spec.name}」：${problem}` };
    }
  }
  return { valid: true, field_index: -1, message: "" };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export interface ScheduleDraft {
  preset: "daily" | "weekly" | "monthly" | "custom";
  daily_time: string;
  weekly_days: number[];
  weekly_time: string;
  monthly_day: number;
  monthly_time: string;
  custom_cron: string;
}

function splitTime(time: string): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return { hour: 9, minute: 0 };
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return { hour: 9, minute: 0 };
  return { hour, minute };
}

/** Build the 5-field cron expression for the currently selected preset. */
export function buildCron(draft: ScheduleDraft): string {
  if (draft.preset === "custom") return draft.custom_cron.trim();
  if (draft.preset === "daily") {
    const { hour, minute } = splitTime(draft.daily_time);
    return `${minute} ${hour} * * *`;
  }
  if (draft.preset === "weekly") {
    const { hour, minute } = splitTime(draft.weekly_time);
    const days = [...new Set(draft.weekly_days)].sort((a, b) => a - b);
    const dayPart = days.length ? days.join(",") : "1";
    return `${minute} ${hour} * * ${dayPart}`;
  }
  const { hour, minute } = splitTime(draft.monthly_time);
  const day = Math.min(28, Math.max(1, draft.monthly_day));
  return `${minute} ${hour} ${day} * *`;
}

/** Human readable rendering used in the preview panel. */
export function describeCron(expression: string): string {
  const check = validateCron(expression);
  if (!check.valid) return check.message;
  const [minute, hour, dom, month, dow] = expression.trim().split(/\s+/);
  const time = `${pad2(Number(hour))}:${pad2(Number(minute))}`;
  if (dom !== "*" && dow === "*" && month === "*" && /^\d+$/.test(dom)) {
    return `每月 ${dom} 日 ${time}`;
  }
  if (dom === "*" && month === "*" && /^[\d,]+$/.test(dow)) {
    const days = dow.split(",").map((d) => WEEKDAY_LABELS[Number(d)] ?? d).join("、");
    return `每${days} ${time}`;
  }
  if (dom === "*" && month === "*" && dow === "*") return `每天 ${time}`;
  return `cron：${expression.trim()}`;
}
