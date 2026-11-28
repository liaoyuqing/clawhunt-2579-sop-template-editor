// JSON import / export panel.
//
// AC3: when the uploaded file is invalid, every error returned by sop-lint is
//      listed - no truncation, no "show more" collapse. Warnings are listed in
//      a separate group, also in full.
// AC4: what is exported round-trips through import unchanged; the panel shows
//      the round-trip verdict computed by the same helper the test uses.

import { useMemo, useRef, useState } from "react";
import { Alert, Button, Card, Divider, Space, Tag, Upload } from "tdesign-react";
import type { LintIssue, LintResult, SopTemplate } from "../../types/sop";
import {
  exportFileName,
  importTemplateText,
  roundTrip,
  serializeTemplate,
} from "../../lib/sop-json";
import { runLint } from "../../api/sop";

export interface JsonIOProps {
  template: SopTemplate;
  publishedVersion: number | null;
  onImported: (template: SopTemplate) => void;
  /** Called with the raw text read from the uploaded file (used by tests). */
  onRawText?: (text: string) => void;
}

interface ImportState {
  fileName: string;
  errors: LintIssue[];
  warnings: LintIssue[];
  parseError: string | null;
  imported: boolean;
}

export const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** Download helper kept separate so tests can assert the produced payload. */
export function triggerDownload(fileName: string, content: string): void {
  if (typeof document === "undefined") return;
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export default function JsonIO({ template, publishedVersion, onImported, onRawText }: JsonIOProps) {
  const [importState, setImportState] = useState<ImportState | null>(null);
  const [busy, setBusy] = useState(false);
  const [roundTripNote, setRoundTripNote] = useState<string | null>(null);
  const lastText = useRef<string>("");

  const exportText = useMemo(() => serializeTemplate(template), [template]);

  const handleExport = () => {
    const fileName = exportFileName(template, publishedVersion);
    triggerDownload(fileName, exportText);
    setRoundTripNote("已导出 " + fileName + "（" + exportText.length + " 字节）");
  };

  const handleVerifyRoundTrip = () => {
    const result = roundTrip(template);
    setRoundTripNote(
      result.identical
        ? "往返校验一致：导出 " + result.text.length + " 字节，重新导入后逐字段相同"
        : "往返校验不一致，请检查导入逻辑",
    );
  };

  /** Core import pipeline, shared by the upload widget and the tests. */
  const processText = async (text: string, fileName: string) => {
    lastText.current = text;
    onRawText?.(text);
    setBusy(true);
    setRoundTripNote(null);
    try {
      // 1. client side parse + structural lint, so we can show errors even when
      //    the server call fails.
      const local = importTemplateText(text);
      // 2. server side sop-lint: it knows extra registry rules (schema version,
      //    category whitelist, total duration budget).
      let server: LintResult | null = null;
      try {
        server = await runLint(local.template ?? JSON.parse(text || "null"));
      } catch {
        server = null;
      }
      const errors = [...local.errors];
      const warnings = [...local.warnings];
      if (server) {
        for (const issue of server.errors) {
          if (!errors.some((e) => e.code === issue.code && e.path === issue.path)) errors.push(issue);
        }
        for (const issue of server.warnings) {
          if (!warnings.some((e) => e.code === issue.code && e.path === issue.path)) warnings.push(issue);
        }
      }
      const ok = errors.length === 0 && local.template !== null;
      setImportState({
        fileName: fileName,
        errors: errors,
        warnings: warnings,
        parseError: local.parse_error,
        imported: ok,
      });
      if (ok && local.template) onImported(local.template);
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = (files: unknown) => {
    const list = Array.isArray(files) ? files : [files];
    const first = list[0] as (File & { raw?: File }) | undefined;
    // tdesign hands back UploadFile wrappers; the real File lives on .raw.
    const file = first && first.raw instanceof File ? first.raw : first;
    if (!file || typeof file.name !== "string" || typeof file.size !== "number") return;
    if (file.size > MAX_FILE_BYTES) {
      setImportState({
        fileName: file.name,
        errors: [
          {
            path: "",
            code: "FILE_TOO_LARGE",
            message: "文件超过 2 MB 上限，当前 " + Math.ceil(file.size / 1024) + " KB",
          },
        ],
        warnings: [],
        parseError: null,
        imported: false,
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      void processText(String(reader.result ?? ""), file.name);
    };
    reader.onerror = () => {
      setImportState({
        fileName: file.name,
        errors: [{ path: "", code: "FILE_READ_ERROR", message: "文件读取失败，请重试" }],
        warnings: [],
        parseError: null,
        imported: false,
      });
    };
    reader.readAsText(file, "utf-8");
  };

  return (
    <Card className="sop-card" title="JSON 导入导出" subtitle="导出为稳定格式；导入时列出 sop-lint 的全部错误与警告">
      <div className="sop-io-row">
        <Space align="center">
          <Button theme="primary" variant="outline" onClick={handleExport}>
            导出 JSON
          </Button>
          <Button variant="text" onClick={handleVerifyRoundTrip}>
            校验往返一致
          </Button>
          <span className="sop-hint-inline">
            文件名 {exportFileName(template, publishedVersion)} · {exportText.length} 字节
          </span>
        </Space>
      </div>

      {roundTripNote && <Alert className="sop-io-note" theme="success" message={roundTripNote} />}

      <Divider />

      <div className="sop-io-row">
        <Upload
          accept="application/json,.json"
          theme="custom"
          autoUpload={false}
          max={1}
          disabled={busy}
          onChange={(files) => handleUpload(files)}
        >
          <Button theme="primary" loading={busy}>
            选择 JSON 文件导入
          </Button>
        </Upload>
        <span className="sop-hint-inline">仅接受 .json，单个文件不超过 2 MB；导入前会先跑本地校验再跑服务端 sop-lint</span>
      </div>

      {importState && (
        <div className="sop-import-result" data-testid="import-result">
          <div className="sop-import-head">
            <strong>{importState.fileName}</strong>
            {importState.imported ? (
              <Tag theme="success" variant="light">
                校验通过，已载入编辑器
              </Tag>
            ) : (
              <Tag theme="danger" variant="light">
                校验未通过，导入已阻止
              </Tag>
            )}
          </div>

          {importState.parseError && (
            <Alert theme="error" message={"文件不是合法 JSON：" + importState.parseError} />
          )}

          <IssueList
            testId="import-errors"
            title="错误（errors）"
            theme="error"
            issues={importState.errors}
            emptyText="没有错误"
          />
          <IssueList
            testId="import-warnings"
            title="警告（warnings）"
            theme="warning"
            issues={importState.warnings}
            emptyText="没有警告"
          />

          <p className="sop-hint">
            共 {importState.errors.length} 条错误、{importState.warnings.length} 条警告，全部列出、未截断。
            {importState.errors.length > 0 ? "修正后重新导入；错误未清空前不会覆盖编辑器内容。" : ""}
          </p>
        </div>
      )}
    </Card>
  );
}

function IssueList({
  testId,
  title,
  theme,
  issues,
  emptyText,
}: {
  testId: string;
  title: string;
  theme: "error" | "warning";
  issues: LintIssue[];
  emptyText: string;
}) {
  return (
    <section className="sop-issue-group" data-testid={testId}>
      <h5 className="sop-issue-title">
        <Tag theme={theme === "error" ? "danger" : "warning"} variant="light">
          {title}
        </Tag>
        <span className="sop-hint-inline">共 {issues.length} 条</span>
      </h5>
      {issues.length === 0 ? (
        <p className="sop-hint">{emptyText}</p>
      ) : (
        <ol className="sop-issue-list">
          {issues.map((issue, index) => (
            <li className="sop-issue" key={issue.code + "-" + issue.path + "-" + index}>
              <code className="sop-issue-path">{issue.path || "（根节点）"}</code>
              <span className="sop-issue-code">{issue.code}</span>
              <span className="sop-issue-message">{issue.message}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
