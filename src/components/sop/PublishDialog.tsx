// Publish dialog.
//
// AC1: the confirm button is disabled while release_notes is empty (or only
//      whitespace). The rule lives in one exported helper, isReleaseNotesValid,
//      so the unit test asserts exactly the predicate the button uses.
// AC2: the version diff against the previously published version is rendered
//      in three fixed buckets - added, removed, modified - and modified steps
//      show a field level before/after table (old value struck through, new
//      value on a green background).

import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Dialog, Divider, Loading, Space, Tag, Textarea } from "tdesign-react";
import type { SopTemplate, TemplateDiff } from "../../types/sop";
import { diffTotals, isEmptyDiff } from "../../lib/template-diff";
import { fetchDiff, publish } from "../../api/sop";

export const RELEASE_NOTES_MIN_LENGTH = 1;

/** Single source of truth for "may the user publish?". */
export function isReleaseNotesValid(notes: string): boolean {
  return notes.trim().length >= RELEASE_NOTES_MIN_LENGTH;
}

export interface PublishDialogProps {
  visible: boolean;
  template: SopTemplate;
  publishedVersion: number | null;
  onClose: () => void;
  onPublished?: (version: number) => void;
}

export default function PublishDialog({
  visible,
  template,
  publishedVersion,
  onClose,
  onPublished,
}: PublishDialogProps) {
  const [notes, setNotes] = useState("");
  const [diff, setDiff] = useState<TemplateDiff | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ version: number } | null>(null);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setDiffLoading(true);
    setDiffError(null);
    fetchDiff(template)
      .then((result) => {
        if (alive) setDiff(result);
      })
      .catch((error: unknown) => {
        if (alive) setDiffError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (alive) setDiffLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [visible, template]);

  const notesValid = isReleaseNotesValid(notes);
  const totals = useMemo(() => (diff ? diffTotals(diff) : null), [diff]);

  const handleConfirm = async () => {
    if (!notesValid) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await publish(template, notes.trim());
      setReceipt({ version: result.published_version });
      onPublished?.(result.published_version);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : String(error));
    } finally {
      setSubmitting(false);
    }
  };

  const fromLabel = publishedVersion === null ? "首次发布" : "v" + publishedVersion;

  return (
    <Dialog
      visible={visible}
      header={"发布模板 · 与 " + fromLabel + " 的差异"}
      width={880}
      onClose={onClose}
      footer={
        <Space>
          <Button variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button
            tag="button"
            theme="primary"
            disabled={!notesValid}
            loading={submitting}
            onClick={handleConfirm}
            className="sop-publish-confirm"
            data-testid="publish-confirm"
          >
            确认发布
          </Button>
        </Space>
      }
    >
      <div className="sop-publish" data-testid="publish-dialog">
        <section className="sop-publish-diff" data-testid="publish-diff">
          <h4 className="sop-section-title">版本差异</h4>
          {diffLoading && <Loading loading text="正在对比上一版本…" />}
          {diffError && <Alert theme="error" message={"读取版本差异失败：" + diffError} />}
          {diff && !diffLoading && (
            <>
              <div className="sop-diff-summary" data-testid="diff-summary">
                <Tag theme="success" variant="light">
                  新增 {totals?.added ?? 0}
                </Tag>
                <Tag theme="danger" variant="light">
                  删除 {totals?.removed ?? 0}
                </Tag>
                <Tag theme="warning" variant="light">
                  修改 {totals?.modified ?? 0}
                </Tag>
                <span className="sop-hint-inline">
                  对比基线：v{diff.from_version ?? 0} → 待发布版本 v{diff.to_version ?? 0}
                </span>
              </div>

              {isEmptyDiff(diff) ? (
                <Alert
                  theme="info"
                  title={"与 v" + (diff.from_version ?? 0) + " 相比无步骤变更"}
                  message="仅调整了触发配置或元信息时可以直接发布；发布记录仍会创建新版本。"
                />
              ) : (
                <div className="sop-diff-groups">
                  <DiffGroup
                    theme="success"
                    title="新增步骤"
                    marker="+"
                    items={diff.added.map((c) => ({ seq: c.seq, title: c.title }))}
                    empty="没有新增步骤"
                  />
                  <DiffGroup
                    theme="danger"
                    title="删除步骤"
                    marker="−"
                    items={diff.removed.map((c) => ({ seq: c.seq, title: c.title }))}
                    empty="没有删除步骤"
                  />
                  <div className="sop-diff-group" data-testid="diff-group-modified">
                    <div className="sop-diff-group-head">
                      <Tag theme="warning" variant="light">
                        修改步骤（{diff.modified.length}）
                      </Tag>
                    </div>
                    {diff.modified.length === 0 ? (
                      <p className="sop-hint">没有修改步骤</p>
                    ) : (
                      diff.modified.map((change) => (
                        <div className="sop-diff-step" key={change.seq + "-" + change.step_key}>
                          <div className="sop-diff-step-title">
                            <span className="sop-diff-marker">~</span>
                            <span className="sop-diff-seq">#{change.seq}</span>
                            <span>{change.title}</span>
                          </div>
                          <table className="sop-diff-table">
                            <thead>
                              <tr>
                                <th>字段</th>
                                <th>上一版本</th>
                                <th>当前版本</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(change.fields ?? []).map((field) => (
                                <tr key={field.field}>
                                  <td className="sop-diff-field">{field.label}</td>
                                  <td className="sop-diff-before">
                                    <del>{field.before}</del>
                                  </td>
                                  <td className="sop-diff-after">
                                    <ins>{field.after}</ins>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        <Divider />

        <section className="sop-publish-notes">
          <h4 className="sop-section-title">
            发布说明 <span className="sop-required">必填</span>
          </h4>
          <Textarea
            className="sop-notes-input"
            data-testid="release-notes-input"
            placeholder="写下这次发布改了什么、为什么改，方便后续追溯"
            value={notes}
            maxlength={500}
            onChange={(next) => setNotes(String(next))}
          />
          <div className="sop-notes-footer">
            {notesValid ? (
              <span className="sop-hint">已填写 {notes.trim().length} 个字符</span>
            ) : (
              <span className="sop-error" data-testid="release-notes-error">
                请填写本次发布说明
              </span>
            )}
            <span className="sop-hint-inline">{notes.length}/500</span>
          </div>
        </section>

        {receipt && (
          <Alert
            theme="success"
            className="sop-publish-receipt"
            title={"已发布 v" + receipt.version}
            message="发布后该版本不可编辑；如需继续修改，请基于该版本新建草稿。"
          />
        )}
        {submitError && <Alert theme="error" message={"发布失败：" + submitError} />}

        <p className="sop-publish-footnote">
          发布后该版本不可编辑，如需修改请基于该版本新建草稿。
        </p>
      </div>
    </Dialog>
  );
}

function DiffGroup({
  theme,
  title,
  marker,
  items,
  empty,
}: {
  theme: "success" | "danger";
  title: string;
  marker: string;
  items: Array<{ seq: number; title: string }>;
  empty: string;
}) {
  return (
    <div className="sop-diff-group" data-testid={"diff-group-" + (theme === "success" ? "added" : "removed")}>
      <div className="sop-diff-group-head">
        <Tag theme={theme} variant="light">
          {title}（{items.length}）
        </Tag>
      </div>
      {items.length === 0 ? (
        <p className="sop-hint">{empty}</p>
      ) : (
        items.map((item) => (
          <div className="sop-diff-step" key={item.seq + "-" + item.title}>
            <div className="sop-diff-step-title">
              <span className={"sop-diff-marker sop-diff-marker-" + theme}>{marker}</span>
              <span className="sop-diff-seq">#{item.seq}</span>
              <span>{item.title}</span>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
