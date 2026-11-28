// Real browser screenshots for the two screenshot-based acceptance items.
//
// AC2: publish dialog showing the version diff (added / removed / modified).
// AC3: import of an invalid JSON file listing every sop-lint error and warning.
//
// Usage: node tools/capture-screenshots.mjs [baseUrl]
// The script boots a Chromium instance against the already running preview (or
// dev) server, drives the UI like a user would, and writes PNGs to
// docs/screenshots/ plus a machine readable log to docs/checks/.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const shotsDir = resolve(root, "docs/screenshots");
const checksDir = resolve(root, "docs/checks");

const CHROMIUM_CANDIDATES = [
  process.env.CHROMIUM_PATH,
  "C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe",
  "C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].filter(Boolean);

function findChromium() {
  for (const candidate of CHROMIUM_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error("no chromium binary found; set CHROMIUM_PATH");
}

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";

async function main() {
  await mkdir(shotsDir, { recursive: true });
  await mkdir(checksDir, { recursive: true });

  // The same file that ships as samples/broken-member-onboarding.json; the
  // test suite asserts it is byte-equal to the fixture the unit tests use.
  const brokenTemplateJson = JSON.parse(
    await readFile(resolve(root, "samples/broken-member-onboarding.json"), "utf-8"),
  );

  const browser = await chromium.launch({ executablePath: findChromium(), headless: true });
  const page = await browser.newPage({ viewport: { width: 1360, height: 960 }, deviceScaleFactor: 2 });
  const consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("requestfailed", (req) => consoleErrors.push("requestfailed " + req.url()));
  page.on("response", (res) => {
    if (res.status() >= 400) consoleErrors.push("http" + res.status() + " " + res.url());
  });

  const log = [];
  const record = (ac, key, expected, actual, evidence) =>
    log.push({ ac, key, expected, actual, evidence });

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.waitForSelector(".sop-page-title", { timeout: 30000 });
  record("SETUP", "页面标题", "SOP 模板编辑器 · 触发与发布", await page.textContent(".sop-page-title"), "page");

  // ---------------------------------------------------------------- AC2
  await page.click(".sop-open-publish");
  await page.waitForSelector('[data-testid="publish-dialog"]', { timeout: 20000 });
  await page.waitForSelector('[data-testid="diff-group-modified"]');

  const addedText = (await page.textContent('[data-testid="diff-group-added"]')) ?? "";
  const removedText = (await page.textContent('[data-testid="diff-group-removed"]')) ?? "";
  const modifiedText = (await page.textContent('[data-testid="diff-group-modified"]')) ?? "";
  const summaryText = (await page.textContent('[data-testid="diff-summary"]')) ?? "";
  const confirmDisabledBefore = await page.getAttribute('[data-testid="publish-confirm"]', "disabled");
  const confirmClassBefore = await page.getAttribute('[data-testid="publish-confirm"]', "class");
  const notesErrorVisible = await page.isVisible('[data-testid="release-notes-error"]');

  const delCount = await page.locator('[data-testid="diff-group-modified"] del').count();
  const insCount = await page.locator('[data-testid="diff-group-modified"] ins').count();
  const tableCount = await page.locator('[data-testid="diff-group-modified"] table.sop-diff-table').count();

  record("AC2", "新增步骤分组文案", "包含 季度会员价值复盘", addedText.includes("季度会员价值复盘") ? "包含" : "缺失", "diff-group-added");
  record("AC2", "删除步骤分组文案", "包含 入会 30 天回访", removedText.includes("入会 30 天回访") ? "包含" : "缺失", "diff-group-removed");
  record("AC2", "修改步骤字段级对比表格数", ">=2", String(tableCount), "diff-group-modified table.sop-diff-table");
  record("AC2", "修改项旧值删除线元素数", ">=2", String(delCount), "diff-group-modified del");
  record("AC2", "修改项新值高亮元素数", ">=2", String(insCount), "diff-group-modified ins");
  record("AC2", "差异汇总标签", "新增 1 / 删除 1 / 修改 2", summaryText.replace(/\s+/g, " ").trim(), "diff-summary");
  record("AC1", "空 release_notes 时按钮 disabled 属性", "true", String(confirmDisabledBefore === "" || confirmDisabledBefore === "disabled"), "publish-confirm[disabled]");
  record("AC1", "空 release_notes 时按钮样式类", "含 t-is-disabled", confirmClassBefore?.includes("t-is-disabled") ? "含" : "不含", "publish-confirm[class]");
  record("AC1", "空 release_notes 时提示文案", "可见", notesErrorVisible ? "可见" : "不可见", "release-notes-error");

  await page.screenshot({ path: resolve(shotsDir, "ac2-publish-dialog-version-diff.png"), fullPage: false });

  // Type notes so the same dialog also shows the enabled state, then revert so
  // the shot above stays representative of the empty state.
  await page.fill('[data-testid="release-notes-input"]', "调整接待时长与负责人角色，新增季度复盘步骤");
  await page.waitForFunction(
    () => !document.querySelector('[data-testid="publish-confirm"]')?.classList.contains("t-is-disabled"),
  );
  const confirmDisabledAfter = await page.getAttribute('[data-testid="publish-confirm"]', "disabled");
  record("AC1", "填写 release_notes 后按钮 disabled 属性", "null", String(confirmDisabledAfter), "publish-confirm[disabled]");
  await page.screenshot({ path: resolve(shotsDir, "ac1-publish-notes-filled.png"), fullPage: false });
  await page.fill('[data-testid="release-notes-input"]', "");

  await page.click(".t-dialog__close");
  // tdesign keeps the dialog mounted but hidden after closing.
  await page.waitForSelector(".t-dialog__ctx", { state: "hidden", timeout: 15000 });

  // ---------------------------------------------------------------- AC3
  await page.setInputFiles(
    'input[type="file"]',
    {
      name: "broken-member-onboarding.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(brokenTemplateJson, null, 2), "utf-8"),
    },
  );
  await page.waitForSelector('[data-testid="import-result"]', { timeout: 20000 });
  await page.waitForTimeout(400);

  const errorRows = await page.locator('[data-testid="import-errors"] li.sop-issue').count();
  const warningRows = await page.locator('[data-testid="import-warnings"] li.sop-issue').count();
  const errorText = (await page.textContent('[data-testid="import-errors"]')) ?? "";
  const warningText = (await page.textContent('[data-testid="import-warnings"]')) ?? "";
  const footerText = (await page.textContent('[data-testid="import-result"]')) ?? "";

  record("AC3", "错误条目渲染数量", "与 sop-lint 返回的 errors 数一致", String(errorRows), "import-errors li.sop-issue");
  record("AC3", "警告条目渲染数量", "与 sop-lint 返回的 warnings 数一致", String(warningRows), "import-warnings li.sop-issue");
  record("AC3", "错误码覆盖（抽查）", "含 META_NAME_EMPTY/STEP_SEQ_DUPLICATE/SCHEMA_VERSION_UNSUPPORTED",
    ["META_NAME_EMPTY", "STEP_SEQ_DUPLICATE", "SCHEMA_VERSION_UNSUPPORTED"].filter((c) => errorText.includes(c)).join(","),
    "import-errors");
  record("AC3", "警告码覆盖（抽查）", "含 STEP_DURATION_UNSET/OUTPUT_NOT_DECLARED",
    ["STEP_DURATION_UNSET", "OUTPUT_NOT_DECLARED"].filter((c) => warningText.includes(c)).join(","),
    "import-warnings");
  record("AC3", "导入状态文案", "校验未通过，导入已阻止",
    footerText.includes("校验未通过，导入已阻止") ? "校验未通过，导入已阻止" : "未出现",
    "import-result");
  record("AC3", "合计文案", "共 " + errorRows + " 条错误、" + warningRows + " 条警告",
    (footerText.match(/共 \d+ 条错误、\d+ 条警告/) ?? ["未出现"])[0],
    "import-result p.sop-hint");

  await page.locator('[data-testid="import-result"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: resolve(shotsDir, "ac3-import-error-list.png"), fullPage: false });

  // Element level crop of the issue lists, so the evidence is readable even
  // when the surrounding page is taller than the viewport.
  await page.locator('[data-testid="import-result"]').screenshot({
    path: resolve(shotsDir, "ac3-import-error-list-crop.png"),
  });

  // ---------------------------------------------------------------- extra
  await page.locator('[data-testid="trigger-schedule-panel"]').scrollIntoViewIfNeeded();
  await page.click("text=试运行预览");
  await page.waitForSelector('[data-testid="dry-run-result"]', { timeout: 20000 });
  const dryRunText = (await page.textContent('[data-testid="dry-run-result"]')) ?? "";
  record("SCOPE", "dry-run 预览文案", "含 按当前配置将触发 N 个对象",
    (dryRunText.match(/按当前配置将触发 \d+ 个对象/) ?? ["未出现"])[0], "dry-run-result");
  await page.screenshot({ path: resolve(shotsDir, "dry-run-preview.png"), fullPage: false });

  await page.locator(".sop-preview").scrollIntoViewIfNeeded();
  await page.screenshot({ path: resolve(shotsDir, "template-preview.png"), fullPage: false });

  await browser.close();

  const lines = log.map((row) => [row.ac, row.key, row.expected, row.actual, row.evidence].join("｜"));
  await writeFile(resolve(checksDir, "ac-states.log"), ["AC编号｜状态项｜期望值｜实测值｜证据文件", ...lines].join("\n") + "\n", "utf-8");
  await writeFile(
    resolve(checksDir, "screenshots.log"),
    [
      "screenshot capture log",
      "baseUrl=" + baseUrl,
      "chromium=" + findChromium(),
      "viewport=1360x960 dpr=2",
      "errors=" + JSON.stringify({ count: errorRows, warnings: warningRows }),
      "consoleErrors=" + JSON.stringify(consoleErrors),
      lines.join("\n"),
      "",
    ].join("\n"),
    "utf-8",
  );
  process.stdout.write(lines.join("\n") + "\n");
  process.stdout.write("consoleErrors=" + JSON.stringify(consoleErrors) + "\n");
}

main().catch((error) => {
  process.stderr.write("capture failed: " + (error?.stack ?? String(error)) + "\n");
  process.exit(1);
});
