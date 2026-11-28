// AC3: importing an invalid file must list every error and every warning that
// sop-lint returns - nothing hidden behind "show more".
//
// The upload is driven through the underlying <input type="file"> change event,
// which is exactly what the browser fires when the user picks a file; the
// tdesign wrapper only adds its own file list on top of it.

import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import JsonIO from "../src/components/sop/JsonIO";
import { brokenTemplateJson, publishedTemplate } from "../src/mock/fixtures";
import { importTemplateText } from "../src/lib/sop-json";
import { runServerLint } from "../src/mock/backend";

const expectedIssues = runServerLint(brokenTemplateJson);

function jsonFile(name: string, payload: unknown): File {
  return new File([JSON.stringify(payload, null, 2)], name, { type: "application/json" });
}

function upload(container: HTMLElement, file: File): void {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  expect(input).not.toBeNull();
  fireEvent.change(input, { target: { files: [file] } });
}

describe("AC3 - 导入不合法文件时列出全部错误", () => {
  it("the server lint returns a non trivial number of issues for the fixture", () => {
    expect(expectedIssues.errors.length).toBeGreaterThanOrEqual(10);
    expect(expectedIssues.warnings.length).toBeGreaterThanOrEqual(4);
  });

  it("renders every error row, one DOM node per issue", async () => {
    const { container } = render(
      <JsonIO template={publishedTemplate} publishedVersion={1} onImported={() => {}} />,
    );
    upload(container, jsonFile("broken-template.json", brokenTemplateJson));
    await waitFor(() => expect(screen.getByTestId("import-result")).toBeInTheDocument());

    const errorGroup = screen.getByTestId("import-errors");
    const rows = errorGroup.querySelectorAll("li.sop-issue");
    expect(rows.length).toBe(expectedIssues.errors.length);

    // Spot check that the specific problems the fixture encodes are present.
    expect(errorGroup.textContent).toContain("META_NAME_EMPTY");
    expect(errorGroup.textContent).toContain("STEP_SEQ_DUPLICATE");
    expect(errorGroup.textContent).toContain("STEP_KEY_DUPLICATE");
    expect(errorGroup.textContent).toContain("STEP_ASSIGNEE_EMPTY");
    expect(errorGroup.textContent).toContain("SCHEMA_VERSION_UNSUPPORTED");
    // The footer states the true totals, so a truncated list would be obvious.
    expect(
      screen.getByText(new RegExp("共 " + expectedIssues.errors.length + " 条错误")),
    ).toBeInTheDocument();
  });

  it("renders the warnings group separately and in full", async () => {
    const { container } = render(
      <JsonIO template={publishedTemplate} publishedVersion={1} onImported={() => {}} />,
    );
    upload(container, jsonFile("broken-template.json", brokenTemplateJson));
    await waitFor(() => expect(screen.getByTestId("import-warnings")).toBeInTheDocument());
    const warnRows = screen.getByTestId("import-warnings").querySelectorAll("li.sop-issue");
    expect(warnRows.length).toBe(expectedIssues.warnings.length);
    expect(screen.getByTestId("import-warnings").textContent).toContain("OUTPUT_NOT_DECLARED");
  });

  it("blocks the import and keeps the editor content when errors exist", async () => {
    let imported = 0;
    const { container } = render(
      <JsonIO template={publishedTemplate} publishedVersion={1} onImported={() => { imported += 1; }} />,
    );
    upload(container, jsonFile("broken-template.json", brokenTemplateJson));
    await waitFor(() => expect(screen.getByTestId("import-result")).toBeInTheDocument());
    expect(imported).toBe(0);
    expect(screen.getByText("校验未通过，导入已阻止")).toBeInTheDocument();
  });

  it("imports a valid file and reports no errors", async () => {
    let importedName = "";
    const { container } = render(
      <JsonIO
        template={publishedTemplate}
        publishedVersion={1}
        onImported={(t) => {
          importedName = t.meta.name;
        }}
      />,
    );
    upload(container, jsonFile("good.json", publishedTemplate));
    await waitFor(() => expect(importedName).toBe("新会员入会接待"));
    expect(screen.getByTestId("import-errors").querySelectorAll("li.sop-issue").length).toBe(0);
  });

  it("surfaces a parse error for a file that is not JSON at all", async () => {
    const { container } = render(
      <JsonIO template={publishedTemplate} publishedVersion={1} onImported={() => {}} />,
    );
    upload(container, new File(["<xml>nope</xml>"], "bad.json", { type: "application/json" }));
    await waitFor(() => expect(screen.getByTestId("import-result")).toBeInTheDocument());
    const errors = screen.getByTestId("import-errors").textContent ?? "";
    expect(errors).toContain("JSON_PARSE_ERROR");
    expect(importTemplateText("<xml>nope</xml>").parse_error).toContain("不是合法的 JSON");
  });
});
