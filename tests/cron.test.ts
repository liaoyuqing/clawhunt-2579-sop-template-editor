import { describe, expect, it } from "vitest";
import { buildCron, describeCron, validateCron, WEEKDAY_LABELS } from "../src/lib/cron";

describe("cron builder", () => {
  it("builds a daily expression from the time picker", () => {
    expect(
      buildCron({
        preset: "daily",
        daily_time: "09:05",
        weekly_days: [1],
        weekly_time: "09:00",
        monthly_day: 1,
        monthly_time: "09:00",
        custom_cron: "",
      }),
    ).toBe("5 9 * * *");
  });

  it("builds a weekly expression with sorted, de-duplicated weekdays", () => {
    expect(
      buildCron({
        preset: "weekly",
        daily_time: "09:00",
        weekly_days: [4, 1, 4],
        weekly_time: "10:30",
        monthly_day: 1,
        monthly_time: "09:00",
        custom_cron: "",
      }),
    ).toBe("30 10 * * 1,4");
  });

  it("builds a monthly expression and clamps the day to 28", () => {
    expect(
      buildCron({
        preset: "monthly",
        daily_time: "09:00",
        weekly_days: [1],
        weekly_time: "09:00",
        monthly_day: 31,
        monthly_time: "08:00",
        custom_cron: "",
      }),
    ).toBe("0 8 28 * *");
  });

  it("passes a custom expression through untouched", () => {
    expect(
      buildCron({
        preset: "custom",
        daily_time: "09:00",
        weekly_days: [1],
        weekly_time: "09:00",
        monthly_day: 1,
        monthly_time: "09:00",
        custom_cron: "  */15 8-18 * * 1-5  ",
      }),
    ).toBe("*/15 8-18 * * 1-5");
  });
});

describe("cron validation", () => {
  it("accepts the five field shapes the UI can produce", () => {
    for (const expression of ["0 9 * * *", "30 10 * * 1,4", "0 8 28 * *", "*/15 8-18 * * 1-5", "0 0 ? * 1"]) {
      expect(validateCron(expression), expression).toMatchObject({ valid: true });
    }
  });

  it("rejects the wrong number of fields and says how many it saw", () => {
    const result = validateCron("30 10 * *");
    expect(result.valid).toBe(false);
    expect(result.message).toContain("当前 4 段");
  });

  it("rejects an out of range hour and points at field index 1", () => {
    const result = validateCron("0 25 * * *");
    expect(result.valid).toBe(false);
    expect(result.field_index).toBe(1);
    expect(result.message).toContain("超出 0-23");
  });

  it("rejects an inverted range", () => {
    const result = validateCron("0 9 * * 5-1");
    expect(result.valid).toBe(false);
    expect(result.message).toContain("大于终点");
  });

  it("rejects a step with no range or star", () => {
    const result = validateCron("5/15 9 * * *");
    expect(result.valid).toBe(false);
    expect(result.message).toContain("步长只能跟在");
  });

  it("allows ? only in the day-of-month and day-of-week fields", () => {
    expect(validateCron("? 9 * * *").valid).toBe(false);
    expect(validateCron("0 9 ? * 1").valid).toBe(true);
  });

  it("describes the common presets in plain Chinese", () => {
    expect(describeCron("0 9 * * *")).toBe("每天 09:00");
    expect(describeCron("30 10 * * 1,4")).toBe("每周一、周四 10:30");
    expect(describeCron("0 8 28 * *")).toBe("每月 28 日 08:00");
    expect(WEEKDAY_LABELS[0]).toBe("周日");
  });
});
