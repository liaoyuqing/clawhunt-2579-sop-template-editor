// Event condition rows: "object path · operator · value".
//
// The path is picked with a two level cascade (business object -> field) and
// serialised as the dotted path "object.field". The operator set is closed; the
// "in" operator swaps the value box for a multi-value tag input.

import { useMemo } from "react";
import { Button, Cascader, Input, Select, TagInput } from "tdesign-react";
import type { BusinessObject, ConditionOperator, TriggerCondition } from "../../types/sop";

export const OPERATORS: Array<{ value: ConditionOperator; label: string }> = [
  { value: "eq", label: "等于" },
  { value: "ne", label: "不等于" },
  { value: "in", label: "属于" },
  { value: "gte", label: "大于等于" },
  { value: "lte", label: "小于等于" },
  { value: "exists", label: "存在" },
];

export const OPERATOR_SYMBOL: Record<ConditionOperator, string> = {
  eq: "=",
  ne: "!=",
  in: "in",
  gte: ">=",
  lte: "<=",
  exists: "exists",
};

export interface ConditionRowsProps {
  object?: BusinessObject;
  conditions: TriggerCondition[];
  onChange: (next: TriggerCondition[]) => void;
}

/** Split a dotted path into [object, field] for the cascader value. */
function splitPath(path: string): string[] {
  if (!path) return [];
  const parts = path.split(".");
  return parts.length >= 2 ? [parts[0], parts.slice(1).join(".")] : [parts[0]];
}

export default function ConditionRows({ object, conditions, onChange }: ConditionRowsProps) {
  const cascaderOptions = useMemo(() => {
    if (!object) return [];
    return [
      {
        label: object.label + "（" + object.object + "）",
        value: object.object,
        children: object.fields.map((f) => ({ label: f.label + " · " + f.field, value: f.field })),
      },
    ];
  }, [object]);

  const fieldType = (path: string) => {
    const parts = path.split(".");
    if (parts.length < 2) return "string" as const;
    return object?.fields.find((f) => f.field === parts.slice(1).join("."))?.type ?? "string";
  };

  const fieldOptions = (path: string) => {
    const type = fieldType(path);
    if (type !== "enum") return undefined;
    const parts = path.split(".");
    return object?.fields.find((f) => f.field === parts.slice(1).join("."))?.options ?? [];
  };

  const update = (index: number, patch: Partial<TriggerCondition>) => {
    onChange(conditions.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  };

  return (
    <div className="sop-conditions" data-testid="condition-rows">
      <div className="sop-conditions-head">
        <label className="sop-label">触发条件</label>
        <Button
          size="small"
          variant="outline"
          onClick={() =>
            onChange([...conditions, { path: object ? object.object + "." : "", operator: "eq", value: "" }])
          }
        >
          添加条件行
        </Button>
      </div>

      {conditions.length === 0 && (
        <p className="sop-hint sop-hint-warn">
          未配置条件，将对该事件的全部对象触发。
        </p>
      )}

      {conditions.map((condition, index) => {
        const enumOptions = fieldOptions(condition.path);
        return (
          <div className="sop-condition-row" key={index} data-testid={"condition-row-" + index}>
            <Cascader
              className="sop-condition-path"
              placeholder="对象 → 字段"
              options={cascaderOptions}
              clearable
              value={splitPath(condition.path)}
              onChange={(next) => {
                const list = Array.isArray(next) ? (next as string[]) : [];
                update(index, { path: list.join(".") });
              }}
            />
            <Select
              className="sop-condition-op"
              value={condition.operator}
              onChange={(next) => {
                const operator = next as ConditionOperator;
                const current = condition.value;
                let value: TriggerCondition["value"] = current;
                if (operator === "exists") value = null;
                else if (operator === "in") value = Array.isArray(current) ? current : current ? [String(current)] : [];
                else if (Array.isArray(current)) value = current[0] ?? "";
                else value = current ?? "";
                update(index, { operator: operator, value: value });
              }}
              options={OPERATORS}
            />
            {condition.operator === "exists" ? (
              <span className="sop-hint-inline sop-condition-value">该字段存在即命中</span>
            ) : condition.operator === "in" ? (
              <TagInput
                className="sop-condition-value"
                placeholder="输入一个取值后回车，可填多个"
                value={Array.isArray(condition.value) ? condition.value : []}
                onChange={(next) => update(index, { value: (next as string[]) ?? [] })}
                tagProps={{ theme: "primary", variant: "light" }}
              />
            ) : enumOptions ? (
              <Select
                className="sop-condition-value"
                placeholder="选择取值"
                value={String(condition.value ?? "") || undefined}
                onChange={(next) => update(index, { value: String(next ?? "") })}
                options={enumOptions.map((o) => ({ label: o, value: o }))}
              />
            ) : (
              <Input
                className="sop-condition-value"
                placeholder="取值"
                value={String(condition.value ?? "")}
                onChange={(next) => update(index, { value: String(next ?? "") })}
              />
            )}
            <Button
              size="small"
              theme="danger"
              variant="text"
              onClick={() => onChange(conditions.filter((_, i) => i !== index))}
            >
              删除
            </Button>
            <span className="sop-condition-raw">
              {condition.path || "（未选路径）"} {OPERATOR_SYMBOL[condition.operator]}{" "}
              {condition.operator === "exists"
                ? ""
                : Array.isArray(condition.value)
                  ? "[" + condition.value.join(", ") + "]"
                  : String(condition.value ?? "")}
            </span>
          </div>
        );
      })}

      {conditions.length > 0 && (
        <p className="sop-hint">
          多个条件行之间是「且」的关系；条件不满足时不创建执行单。
        </p>
      )}
    </div>
  );
}
