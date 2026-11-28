// The editor page that wires the four blocks together: trigger config,
// template preview, publish dialog and JSON import/export.

import { useEffect, useState } from "react";
import { Button, Loading, MessagePlugin, Space, Tag } from "tdesign-react";
import type { SopTemplate, TemplateRecord } from "../../types/sop";
import { fetchTemplateRecord } from "../../api/sop";
import TriggerConfigSection from "./TriggerConfigSection";
import TemplatePreview from "./TemplatePreview";
import PublishDialog from "./PublishDialog";
import JsonIO from "./JsonIO";
import "./sop.css";

export default function TemplateEditorPage() {
  const [record, setRecord] = useState<TemplateRecord | null>(null);
  const [template, setTemplate] = useState<SopTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [publishVisible, setPublishVisible] = useState(false);
  const [publishedVersion, setPublishedVersion] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetchTemplateRecord()
      .then((data) => {
        if (!alive) return;
        setRecord(data);
        setTemplate(data.template);
        setPublishedVersion(data.published_version);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (loading || !template) {
    return (
      <div className="sop-page sop-page-loading">
        <Loading loading text="正在载入模板…" />
      </div>
    );
  }

  return (
    <div className="sop-page">
      <header className="sop-page-head">
        <div>
          <h1 className="sop-page-title">SOP 模板编辑器 · 触发与发布</h1>
          <p className="sop-page-sub">
            模板 {template.meta.key} · 当前已发布版本{" "}
            {publishedVersion === null ? "未发布" : "v" + publishedVersion} ·
            更新于 {new Date(record?.updated_at ?? "").toLocaleString("zh-CN")}
          </p>
        </div>
        <Space>
          <Tag theme="primary" variant="light">
            草稿
          </Tag>
          <Button
            theme="primary"
            onClick={() => setPublishVisible(true)}
            className="sop-open-publish"
          >
            发布
          </Button>
        </Space>
      </header>

      <main className="sop-page-body">
        <TriggerConfigSection
          value={template.trigger}
          onChange={(trigger) => setTemplate({ ...template, trigger: trigger })}
        />
        <TemplatePreview template={template} dirty />
        <JsonIO
          template={template}
          publishedVersion={publishedVersion}
          onImported={(next) => {
            setTemplate(next);
            MessagePlugin.success("已导入模板：" + (next.meta.name || next.meta.key));
          }}
        />
      </main>

      <PublishDialog
        visible={publishVisible}
        template={template}
        publishedVersion={publishedVersion}
        onClose={() => setPublishVisible(false)}
        onPublished={(version) => {
          setPublishedVersion(version);
          MessagePlugin.success("已发布 v" + version);
        }}
      />
    </div>
  );
}
