// AC1: the publish button must be unusable while release_notes is empty.
// Both the pure predicate and the rendered dialog are asserted, so a refactor
// that drops the disabled binding fails here.

import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PublishDialog, { isReleaseNotesValid } from "../src/components/sop/PublishDialog";
import { workingTemplate } from "../src/mock/fixtures";

const noop = () => {};

function notesTextarea(): HTMLTextAreaElement {
  // tdesign forward the data-testid straight onto the <textarea> element.
  const node = screen.getByTestId("release-notes-input");
  expect(node.tagName).toBe("TEXTAREA");
  return node as HTMLTextAreaElement;
}

describe("AC1 - release_notes 为空时发布按钮不可用", () => {
  it("treats empty and whitespace-only notes as invalid", () => {
    expect(isReleaseNotesValid("")).toBe(false);
    expect(isReleaseNotesValid("   ")).toBe(false);
    expect(isReleaseNotesValid("\n\t ")).toBe(false);
  });

  it("accepts a single real character", () => {
    expect(isReleaseNotesValid("改")).toBe(true);
    expect(isReleaseNotesValid("  补充季度复盘  ")).toBe(true);
  });

  it("renders the confirm button disabled before any input", async () => {
    render(<PublishDialog visible template={workingTemplate} publishedVersion={1} onClose={noop} />);
    const confirm = await screen.findByTestId("publish-confirm");
    expect(confirm).toBeDisabled();
    expect(screen.getByTestId("release-notes-error")).toHaveTextContent("请填写本次发布说明");
  });

  it("keeps the button disabled for whitespace only, then enables it on real text", async () => {
    render(<PublishDialog visible template={workingTemplate} publishedVersion={1} onClose={noop} />);
    const confirm = await screen.findByTestId("publish-confirm");
    expect(confirm).toBeDisabled();

    fireEvent.change(notesTextarea(), { target: { value: "    " } });
    expect(confirm).toBeDisabled();

    fireEvent.change(notesTextarea(), { target: { value: "新增季度复盘并调整接待时长" } });
    await waitFor(() => expect(confirm).not.toBeDisabled());
    expect(screen.getByText(/已填写 \d+ 个字符/)).toBeInTheDocument();
  });

  it("goes back to disabled when the notes are cleared again", async () => {
    render(<PublishDialog visible template={workingTemplate} publishedVersion={1} onClose={noop} />);
    const confirm = await screen.findByTestId("publish-confirm");
    fireEvent.change(notesTextarea(), { target: { value: "初版说明" } });
    await waitFor(() => expect(confirm).not.toBeDisabled());
    fireEvent.change(notesTextarea(), { target: { value: "" } });
    await waitFor(() => expect(confirm).toBeDisabled());
  });

  it("renders the three diff buckets against the published version", async () => {
    render(<PublishDialog visible template={workingTemplate} publishedVersion={1} onClose={noop} />);
    await waitFor(() => expect(screen.getByTestId("diff-group-added")).toBeInTheDocument());
    expect(screen.getByTestId("diff-group-added").textContent).toContain("季度会员价值复盘");
    expect(screen.getByTestId("diff-group-removed").textContent).toContain("入会 30 天回访");
    const modified = screen.getByTestId("diff-group-modified");
    expect(modified.querySelectorAll("table.sop-diff-table").length).toBeGreaterThanOrEqual(1);
    expect(modified.querySelectorAll("del").length).toBeGreaterThanOrEqual(2);
    expect(modified.querySelectorAll("ins").length).toBeGreaterThanOrEqual(2);
  });
});
