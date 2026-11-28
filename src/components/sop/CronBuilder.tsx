// Cron constructor: four presets (daily / weekly / monthly / custom) that all
// resolve to a standard 5-field cron expression, plus live validation.

import { useMemo } from "react";
import { Alert, Button, Input, Radio, Select, Space, TimePicker } from "tdesign-react";
import type { CronPreset, ScheduleTriggerConfig } from "../../types/sop";
import { buildCron, describeCron, validateCron, WEEKDAY_LABELS } from "../../lib/cron";

export interface CronBuilderProps {
  value: ScheduleTriggerConfig;
  onChange: (patch: Partial<ScheduleTriggerConfig>) => void;
}

const PRESETS: Array<{ value: CronPreset; label: string }> = [
  { value: "daily", label: "每日" },
  { value: "weekly", label: "每周" },
  { value: "monthly", label: "每月" },
  { value: "custom", label: "自定义" },
];

/** Turn an "HH:mm" string into the time picker value shape. */
function toTimeValue(time: string): string {
  return /^\d{1,2}:\d{2}$/.test(time) ? time.padStart(5, "0") : "09:00";
}

export default function CronBuilder({ value, onChange }: CronBuilderProps) {
  const resolved = useMemo(
    () =>
      buildCron({
        preset: value.preset,
        daily_time: value.daily_time,
        weekly_days: value.weekly_days,
        weekly_time: value.weekly_time,
        monthly_day: value.monthly_day,
        monthly_time: value.monthly_time,
        custom_cron: value.custom_cron,
      }),
    [value],
  );

  const validation = validateCron(resolved);
  const description = describeCron(resolved);

  const apply = (patch: Partial<ScheduleTriggerConfig>) => {
    const next = { ...value, ...patch };
    const cron = buildCron({
      preset: next.preset,
      daily_time: next.daily_time,
      weekly_days: next.weekly_days,
      weekly_time: next.weekly_time,
      monthly_day: next.monthly_day,
      monthly_time: next.monthly_time,
      custom_cron: next.custom_cron,
    });
    onChange({ ...patch, cron: cron });
  };

  return (
    <div className="sop-cron" data-testid="cron-builder">
      <div className="sop-field">
        <label className="sop-label">执行频率</label>
        <Radio.Group
          value={value.preset}
          onChange={(next) => apply({ preset: next as CronPreset })}
          options={PRESETS}
        />
      </div>

      {value.preset === "daily" && (
        <div className="sop-field sop-inline-field">
          <label className="sop-label">每天</label>
          <TimePicker
            className="sop-control-narrow"
            format="HH:mm"
            value={toTimeValue(value.daily_time)}
            onChange={(next) => apply({ daily_time: toTimeValue(String(next ?? "09:00")) })}
          />
          <span className="sop-hint-inline">执行</span>
        </div>
      )}

      {value.preset === "weekly" && (
        <div className="sop-field sop-inline-field">
          <label className="sop-label">每周</label>
          <Select
            className="sop-control"
            multiple
            value={value.weekly_days.map(String)}
            onChange={(next) =>
              apply({
                weekly_days: (Array.isArray(next) ? next : [next])
                  .map((d) => Number(d))
                  .filter((d) => !Number.isNaN(d)),
              })
            }
            options={WEEKDAY_LABELS.map((label, index) => ({ label: label, value: String(index) }))}
          />
          <TimePicker
            className="sop-control-narrow"
            format="HH:mm"
            value={toTimeValue(value.weekly_time)}
            onChange={(next) => apply({ weekly_time: toTimeValue(String(next ?? "09:00")) })}
          />
          <span className="sop-hint-inline">执行</span>
        </div>
      )}

      {value.preset === "monthly" && (
        <div className="sop-field sop-inline-field">
          <label className="sop-label">每月</label>
          <Select
            className="sop-control-narrow"
            value={String(value.monthly_day)}
            onChange={(next) => apply({ monthly_day: Number(next ?? 1) })}
            options={Array.from({ length: 28 }, (_, i) => ({
              label: i + 1 + " 日",
              value: String(i + 1),
            }))}
          />
          <TimePicker
            className="sop-control-narrow"
            format="HH:mm"
            value={toTimeValue(value.monthly_time)}
            onChange={(next) => apply({ monthly_time: toTimeValue(String(next ?? "09:00")) })}
          />
          <span className="sop-hint-inline">执行（每月限定 1-28 日，避免短月缺日）</span>
        </div>
      )}

      {value.preset === "custom" && (
        <div className="sop-field">
          <label className="sop-label">cron 表达式</label>
          <Space align="center">
            <Input
              className="sop-cron-input"
              placeholder="分 时 日 月 周，例如 30 10 * * 1,4"
              value={value.custom_cron}
              status={validation.valid ? "default" : "error"}
              onChange={(next) => apply({ custom_cron: String(next ?? "") })}
            />
            <Button
              size="small"
              variant="outline"
              onClick={() => apply({ custom_cron: "0 9 * * *" })}
            >
              重置为每日 09:00
            </Button>
          </Space>
          <p className="sop-hint">
            支持 *、单个数字、a-b 区间、*/n 步长与逗号列表；日与周字段可用 ? 表示不限。
          </p>
        </div>
      )}

      <Alert
        theme={validation.valid ? "info" : "error"}
        title={validation.valid ? "解析结果：" + description : "表达式不合法：" + validation.message}
        message={"cron：" + resolved}
      />
    </div>
  );
}
