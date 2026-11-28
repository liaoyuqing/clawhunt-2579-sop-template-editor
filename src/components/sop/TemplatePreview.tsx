// Read-only template preview rendered in the same visual language as the
// execution page: numbered step list with role, duration and output fields.

import { Card, Divider, Empty, Space, Tag } from "tdesign-react";
import type { SopTemplate } from "../../types/sop";

export interface StepReadonlyProps {
  seq: number;
  title: string;
  assigneeRole: string;
  estimatedMinutes: number;
  outputs: string[];
  description?: string;
}

/** The single step renderer shared by the preview and (in the real workspace) the execution page. */
export function StepReadonly({
  seq,
  title,
  assigneeRole,
  estimatedMinutes,
  outputs,
  description,
}: StepReadonlyProps) {
  return (
    <li className="sop-step" data-testid={"preview-step-" + seq}>
      <div className="sop-step-index">{seq}</div>
      <div className="sop-step-body">
        <div className="sop-step-title">{title || "（未命名步骤）"}</div>
        <Space size={8} breakLine className="sop-step-meta">
          <Tag variant="light" theme="primary">
            {assigneeRole || "未指定角色"}
          </Tag>
          <span className="sop-step-duration">预计 {estimatedMinutes} 分钟</span>
          {outputs.length > 0 ? (
            <span className="sop-step-outputs">输出：{outputs.join("、")}</span>
          ) : (
            <span className="sop-step-outputs sop-hint-inline">未声明输出字段</span>
          )}
        </Space>
        {description && <p className="sop-step-desc">{description}</p>}
      </div>
    </li>
  );
}

export interface TemplatePreviewProps {
  template: SopTemplate;
  /** True when the preview shows unsaved editor state. */
  dirty?: boolean;
}

export default function TemplatePreview({ template, dirty = true }: TemplatePreviewProps) {
  const totalMinutes = template.steps.reduce((sum, s) => sum + (s.estimated_minutes || 0), 0);

  return (
    <Card
      className="sop-card sop-preview"
      title="整模板预览"
      subtitle="以执行页样式只读展示全部步骤"
      actions={
        dirty ? (
          <Tag theme="warning" variant="light">
            预览（未保存）
          </Tag>
        ) : (
          <Tag theme="success" variant="light">
            已保存版本
          </Tag>
        )
      }
    >
      <div className="sop-preview-head">
        <div>
          <div className="sop-preview-name">{template.meta.name || "（未命名模板）"}</div>
          <div className="sop-preview-meta">
            {template.meta.category || "未分类"} · 负责人 {template.meta.owner_role || "未指定"} ·
            共 {template.steps.length} 个步骤 · 合计 {totalMinutes} 分钟
          </div>
        </div>
      </div>
      <Divider />
      {template.steps.length === 0 ? (
        <Empty description="模板还没有步骤" />
      ) : (
        <ol className="sop-step-list">
          {[...template.steps]
            .sort((a, b) => a.seq - b.seq)
            .map((step) => (
              <StepReadonly
                key={step.step_key || step.seq}
                seq={step.seq}
                title={step.title}
                assigneeRole={step.assignee_role}
                estimatedMinutes={step.estimated_minutes}
                outputs={step.outputs}
                description={step.description}
              />
            ))}
        </ol>
      )}
    </Card>
  );
}
