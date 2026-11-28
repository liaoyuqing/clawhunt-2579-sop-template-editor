// Trigger switch behaviour: each flavour keeps its own values, and the dry-run
// preview reports how many objects would fire.

import { describe, expect, it } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import TriggerConfigSection from "../src/components/sop/TriggerConfigSection";
import { publishedTemplate, workingTemplate } from "../src/mock/fixtures";
import type { TriggerConfig } from "../src/types/sop";

function Harness({ initial }: { initial: TriggerConfig }) {
  const [value, setValue] = useState(initial);
  return <TriggerConfigSection value={value} onChange={setValue} />;
}

describe("trigger configuration", () => {
  it("switches panels without losing the other flavours' values", async () => {
    const user = userEvent.setup();
    render(<Harness initial={publishedTemplate.trigger} />);
    expect(screen.getByTestId("trigger-event-panel")).toBeInTheDocument();

    await user.click(screen.getByText("手动触发"));
    await waitFor(() => expect(screen.getByTestId("trigger-manual-panel")).toBeInTheDocument());
    expect(screen.getByText("仅由会员运营主管手动发起")).toBeInTheDocument();

    await user.click(screen.getByText("事件触发"));
    await waitFor(() => expect(screen.getByTestId("trigger-event-panel")).toBeInTheDocument());
    // The event conditions typed before the switch are still rendered.
    expect(screen.getByTestId("trigger-summary").textContent).toContain("2 个条件".replace("2", "1"));
  });

  it("shows the resolved cron and dedupe window for a schedule trigger", async () => {
    render(<Harness initial={workingTemplate.trigger} />);
    await waitFor(() => expect(screen.getByTestId("trigger-schedule-panel")).toBeInTheDocument());
    // The alert wraps the sentence in its own spans, so match on the panel text.
    expect(screen.getByTestId("trigger-schedule-panel").textContent).toContain("每周一、周四 10:30");
    expect(screen.getByTestId("trigger-summary").textContent).toContain("30 10 * * 1,4");
    expect(screen.getByTestId("trigger-summary").textContent).toContain("去重 86400 秒");
  });

  it("runs the dry-run preview and renders the matched object count", async () => {
    const user = userEvent.setup();
    render(<Harness initial={workingTemplate.trigger} />);
    await waitFor(() => expect(screen.getByTestId("trigger-schedule-panel")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /试运行预览/ }));
    const result = await screen.findByTestId("dry-run-result");
    expect(within(result).getByText(/按当前配置将触发/)).toBeInTheDocument();
    expect(result.textContent).toMatch(/\d+/);
    expect(result.textContent).toContain("样本最多展示 5 条");
  });

  it("adds and removes condition rows on the event panel", async () => {
    const user = userEvent.setup();
    render(<Harness initial={publishedTemplate.trigger} />);
    const rows = () => screen.getAllByTestId(/condition-row-/);
    const before = rows().length;
    await user.click(screen.getByRole("button", { name: "添加条件行" }));
    await waitFor(() => expect(rows().length).toBe(before + 1));
    await user.click(screen.getAllByRole("button", { name: "删除" })[0]);
    await waitFor(() => expect(rows().length).toBe(before));
  });
});
