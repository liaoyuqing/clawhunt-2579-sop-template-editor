// Trigger configuration block: radio group switch plus the three sub-panels.
//
// Each trigger flavour keeps its own slice of state (trigger.event /
// trigger.schedule / trigger.manual), so switching back and forth never
// destroys what the user already typed. Only the selected slice is submitted,
// which is what the proposal promised.

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Card,
  Divider,
  InputNumber,
  Loading,
  Radio,
  Select,
  Space,
  Tag,
  Textarea,
} from "tdesign-react";
import type {
  BusinessObject,
  DryRunResult,
  EventCatalogItem,
  NamedQuery,
  ScheduleTriggerConfig,
  TriggerCondition,
  TriggerConfig,
  TriggerKind,
} from "../../types/sop";
import {
  fetchBusinessObjects,
  fetchEventCatalog,
  fetchNamedQueries,
  runDryRun,
} from "../../api/sop";
import { useAsyncData } from "./hooks";
import CronBuilder from "./CronBuilder";
import ConditionRows from "./ConditionRows";

const TRIGGER_OPTIONS: Array<{ value: TriggerKind; label: string }> = [
  { value: "event", label: "事件触发" },
  { value: "schedule", label: "定时触发" },
  { value: "manual", label: "手动触发" },
];

export interface TriggerConfigSectionProps {
  value: TriggerConfig;
  onChange: (next: TriggerConfig) => void;
}

export default function TriggerConfigSection({ value, onChange }: TriggerConfigSectionProps) {
  const catalog = useAsyncData<{ items: EventCatalogItem[] }>(fetchEventCatalog);
  const objects = useAsyncData<{ items: BusinessObject[] }>(fetchBusinessObjects);
  const queries = useAsyncData<{ items: NamedQuery[] }>(fetchNamedQueries);
  const [dryRun, setDryRun] = useState<DryRunResult | null>(null);
  const [dryRunError, setDryRunError] = useState<string | null>(null);
  const [dryRunning, setDryRunning] = useState(false);

  const eventGroups = useMemo(() => {
    const items = catalog.data?.items ?? [];
    const groups = new Map<string, EventCatalogItem[]>();
    for (const item of items) {
      const bucket = groups.get(item.group) ?? [];
      bucket.push(item);
      groups.set(item.group, bucket);
    }
    return [...groups.entries()].map(([group, options]) => ({
      group: group,
      children: options.map((o) => ({ label: o.label + " · " + o.event_type, value: o.event_type })),
    }));
  }, [catalog.data]);

  const objectOptions = useMemo(
    () => (objects.data?.items ?? []).map((o) => ({ label: o.label, value: o.object })),
    [objects.data],
  );

  const selectedObject = objects.data?.items.find((o) => o.object === value.event.object_path);

  const setKind = (kind: TriggerKind) => onChange({ ...value, kind: kind });

  const patchSchedule = (patch: Partial<ScheduleTriggerConfig>) =>
    onChange({ ...value, schedule: { ...value.schedule, ...patch } });

  const patchEvent = (patch: Partial<TriggerConfig["event"]>) =>
    onChange({ ...value, event: { ...value.event, ...patch } });

  const handleDryRun = useCallback(async () => {
    setDryRunning(true);
    setDryRunError(null);
    try {
      const result = await runDryRun(value);
      setDryRun(result);
    } catch (error) {
      setDryRunError(error instanceof Error ? error.message : String(error));
    } finally {
      setDryRunning(false);
    }
  }, [value]);

  // A stale preview is worse than no preview: drop it whenever the config moves.
  useEffect(() => {
    setDryRun(null);
    setDryRunError(null);
  }, [value]);

  const dedupeUnit = value.schedule.dedupe_window_sec >= 3600 ? "hour" : "minute";
  const dedupeDisplay =
    dedupeUnit === "hour"
      ? Math.round(value.schedule.dedupe_window_sec / 3600)
      : Math.round(value.schedule.dedupe_window_sec / 60);

  const catalogHint = catalog.loading
    ? "正在读取事件目录…"
    : "事件目录共 " + (catalog.data?.items.length ?? 0) + " 条，来自服务端注册表";

  const objectHint = value.event.object_path
    ? "将按 " + value.event.object_path + ".* 的字段路径解析条件"
    : "未选业务对象时，条件行只能填完整点路径";

  const querySummary = value.schedule.named_query
    ? queries.data?.items.find((q) => q.key === value.schedule.named_query)?.sql_summary ?? ""
    : "未选择时按全量对象执行；命名查询由服务端注册表下发";

  const triggerSummary =
    value.kind === "event"
      ? (value.event.event_type || "（未选事件）") +
        " @ " +
        (value.event.object_path || "（未选对象）") +
        " · " +
        value.event.conditions.length +
        " 个条件"
      : value.schedule.cron +
        " · " +
        (value.schedule.named_query || "全量") +
        " · 去重 " +
        value.schedule.dedupe_window_sec +
        " 秒";

  return (
    <Card className="sop-card" title="触发配置" subtitle="选择模板的执行入口；切换方式时各方已填内容会保留">
      <Radio.Group
        className="sop-trigger-switch"
        value={value.kind}
        onChange={(next) => setKind(next as TriggerKind)}
        options={TRIGGER_OPTIONS}
      />
      <Divider />

      {value.kind === "event" && (
        <div className="sop-panel" data-testid="trigger-event-panel">
          <div className="sop-field">
            <label className="sop-label">事件类型</label>
            <Select
              className="sop-control"
              placeholder="按分组选择事件"
              filterable
              clearable
              value={value.event.event_type || undefined}
              onChange={(next) => patchEvent({ event_type: String(next ?? "") })}
              options={eventGroups}
            />
            <p className="sop-hint">{catalogHint}</p>
          </div>

          <div className="sop-field">
            <label className="sop-label">业务对象路径</label>
            <Select
              className="sop-control"
              placeholder="选择该事件所属的业务对象"
              clearable
              value={value.event.object_path || undefined}
              onChange={(next) => patchEvent({ object_path: String(next ?? "") })}
              options={objectOptions}
            />
            <p className="sop-hint">{objectHint}</p>
          </div>

          <ConditionRows
            object={selectedObject}
            conditions={value.event.conditions}
            onChange={(conditions: TriggerCondition[]) => patchEvent({ conditions: conditions })}
          />
        </div>
      )}

      {value.kind === "schedule" && (
        <div className="sop-panel" data-testid="trigger-schedule-panel">
          <CronBuilder value={value.schedule} onChange={patchSchedule} />

          <div className="sop-field">
            <label className="sop-label">命名查询</label>
            <Select
              className="sop-control"
              placeholder="从服务端注册表选择待触发对象集"
              filterable
              clearable
              value={value.schedule.named_query || undefined}
              onChange={(next) => patchSchedule({ named_query: String(next ?? "") })}
              options={(queries.data?.items ?? []).map((q) => ({
                label: q.label + "（" + q.key + "）",
                value: q.key,
              }))}
            />
            <p className="sop-hint">{querySummary}</p>
          </div>

          <div className="sop-field">
            <label className="sop-label">去重窗口</label>
            <Space align="center">
              <InputNumber
                className="sop-control-narrow"
                min={0}
                step={5}
                theme="normal"
                value={dedupeDisplay}
                onChange={(next) => {
                  const amount = Number(next ?? 0);
                  const seconds = dedupeUnit === "hour" ? amount * 3600 : amount * 60;
                  patchSchedule({ dedupe_window_sec: Math.max(0, seconds) });
                }}
              />
              <span className="sop-hint-inline">
                {dedupeUnit === "hour" ? "小时" : "分钟"}内同一对象只触发一次；0 表示不去重
              </span>
            </Space>
            <p className="sop-hint">当前去重窗口：{value.schedule.dedupe_window_sec} 秒</p>
          </div>

          <div className="sop-dryrun">
            <Space align="center">
              <Button theme="primary" variant="outline" onClick={handleDryRun} loading={dryRunning}>
                试运行预览
              </Button>
              <span className="sop-hint-inline">这是预览，不会真正触发</span>
            </Space>
            {dryRunning && <Loading loading text="正在计算将被触发的对象…" />}
            {dryRunError && <p className="sop-error">试运行失败：{dryRunError}</p>}
            {dryRun && !dryRunning && (
              <div className="sop-dryrun-result" data-testid="dry-run-result">
                <p className="sop-dryrun-count">
                  按当前配置将触发 <strong>{dryRun.matched_count}</strong> 个对象
                </p>
                <Space size={4} breakLine>
                  {dryRun.sample.map((item) => (
                    <Tag key={item.object_id} variant="light">
                      {item.object_id} · {item.matched_rule}
                    </Tag>
                  ))}
                </Space>
                <p className="sop-hint">
                  样本最多展示 5 条；计算时间{" "}
                  {new Date(dryRun.generated_at).toLocaleString("zh-CN")}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {value.kind === "manual" && (
        <div className="sop-panel" data-testid="trigger-manual-panel">
          <p className="sop-hint">
            手动触发不配置事件与定时规则，由有权限的角色在执行页点「新建执行」时选择模板。
          </p>
          <div className="sop-field">
            <label className="sop-label">说明</label>
            <Textarea
              className="sop-control"
              placeholder="例如：仅由会员运营主管手动发起"
              value={value.manual.note}
              onChange={(note) =>
                onChange({ ...value, manual: { ...value.manual, note: String(note) } })
              }
            />
          </div>
          <div className="sop-field">
            <label className="sop-label">发起时是否允许指定对象</label>
            <Radio.Group
              value={value.manual.allow_target_selection ? "yes" : "no"}
              onChange={(next) =>
                onChange({
                  ...value,
                  manual: { ...value.manual, allow_target_selection: next === "yes" },
                })
              }
              options={[
                { value: "yes", label: "允许，发起时选择对象" },
                { value: "no", label: "不允许，直接创建空执行单" },
              ]}
            />
          </div>
        </div>
      )}

      {value.kind !== "manual" && (
        <div className="sop-summary">
          <span className="sop-summary-label">当前提交的触发配置</span>
          <code className="sop-summary-code" data-testid="trigger-summary">
            {triggerSummary}
          </code>
        </div>
      )}
    </Card>
  );
}
