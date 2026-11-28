// Fictional fixture data for the mock API. No real organisation, person or
// customer appears here; every name below is invented for the demo.

import type {
  BusinessObject,
  EventCatalogItem,
  NamedQuery,
  SopTemplate,
} from "../types/sop";

export const ORG_ID = "6f1c2a70-0000-4000-8000-000000000001";
export const SITE_ID = "6f1c2a70-0000-4000-8000-000000000002";
export const TEMPLATE_ID = "9a7d40c1-2b3e-4c55-9f10-8d2e6a4b7c01";

export const eventCatalog: EventCatalogItem[] = [
  { event_type: "member.created", label: "会员创建", group: "会员", description: "新会员档案建立时触发" },
  { event_type: "member.level_changed", label: "会员等级变更", group: "会员", description: "等级由低到高或由高到低变更时触发" },
  { event_type: "member.renewed", label: "会员续费", group: "会员", description: "会费到账并生成续费记录时触发" },
  { event_type: "space.booking_confirmed", label: "空间预订确认", group: "空间", description: "预订审核通过时触发" },
  { event_type: "space.booking_cancelled", label: "空间预订取消", group: "空间", description: "预订被取消或超时释放时触发" },
  { event_type: "resource.request_submitted", label: "资源对接申请提交", group: "资源对接", description: "会员提交资源对接需求时触发" },
  { event_type: "resource.request_matched", label: "资源对接撮合成功", group: "资源对接", description: "需求与被对接方匹配成功时触发" },
  { event_type: "task.overdue", label: "任务超期", group: "工作台", description: "任务超过约定完成时间仍未关闭时触发" },
];

export const businessObjects: BusinessObject[] = [
  {
    object: "member",
    label: "会员",
    fields: [
      { field: "id", label: "会员编号", type: "string" },
      { field: "level", label: "会员等级", type: "enum", options: ["普通", "银卡", "金卡", "理事"] },
      { field: "industry", label: "所属行业", type: "string" },
      { field: "joined_months", label: "在会月数", type: "number" },
      { field: "annual_fee_cents", label: "年费（分）", type: "number" },
    ],
  },
  {
    object: "booking",
    label: "空间预订",
    fields: [
      { field: "id", label: "预订编号", type: "string" },
      { field: "space_type", label: "空间类型", type: "enum", options: ["会议室", "路演厅", "洽谈区"] },
      { field: "attendee_count", label: "参与人数", type: "number" },
      { field: "duration_minutes", label: "时长（分钟）", type: "number" },
    ],
  },
  {
    object: "resource_request",
    label: "资源对接申请",
    fields: [
      { field: "id", label: "申请编号", type: "string" },
      { field: "category", label: "需求类别", type: "enum", options: ["资金", "渠道", "供应链", "人才"] },
      { field: "priority", label: "优先级", type: "enum", options: ["低", "中", "高"] },
      { field: "age_days", label: "提出天数", type: "number" },
    ],
  },
];

export const namedQueries: NamedQuery[] = [
  {
    key: "members_gold_plus",
    label: "金卡及以上会员",
    description: "等级为金卡或理事的会员",
    sql_summary: "select id from member where level in (:gold, :director) and deleted_at is null",
  },
  {
    key: "members_renew_due_30d",
    label: "30 天内到期会员",
    description: "会籍在 30 天内到期的会员",
    sql_summary: "select id from member where expires_at between now() and now() + interval 30 day",
  },
  {
    key: "bookings_unconfirmed",
    label: "未确认的空间预订",
    description: "提交超过 24 小时仍未确认的预订",
    sql_summary: "select id from booking where status = :pending and created_at <= now() - interval 24 hour",
  },
  {
    key: "requests_high_priority",
    label: "高优先级资源申请",
    description: "优先级为高的资源对接申请",
    sql_summary: "select id from resource_request where priority = :high",
  },
];

/** Version 1, the currently published baseline. */
export const publishedTemplate: SopTemplate = {
  schema_version: "sop.template/1.0",
  meta: {
    key: "member_onboarding",
    name: "新会员入会接待",
    category: "会员运营",
    owner_role: "会员运营专员",
    description: "会员缴费入会后，从建档到首次空间体验的标准接待流程",
  },
  trigger: {
    kind: "event",
    event: {
      event_type: "member.renewed",
      object_path: "member",
      conditions: [{ path: "member.level", operator: "in", value: ["金卡", "理事"] }],
    },
    schedule: {
      preset: "daily",
      daily_time: "09:00",
      weekly_days: [1],
      weekly_time: "09:00",
      monthly_day: 1,
      monthly_time: "09:00",
      custom_cron: "0 9 * * *",
      cron: "0 9 * * *",
      named_query: "",
      dedupe_window_sec: 0,
    },
    manual: { allow_target_selection: true, note: "仅由会员运营主管手动发起" },
  },
  steps: [
    {
      seq: 1,
      step_key: "welcome_call",
      title: "入会当日电话接待",
      assignee_role: "会员运营专员",
      estimated_minutes: 20,
      outputs: ["reception_note"],
      description: "电话确认会员资料与服务偏好，记录接待要点",
    },
    {
      seq: 2,
      step_key: "profile_enrich",
      title: "补全会员档案",
      assignee_role: "数据运营",
      estimated_minutes: 15,
      outputs: ["profile_completeness"],
      description: "补齐行业、主营方向与可对接资源字段",
    },
    {
      seq: 3,
      step_key: "space_tour",
      title: "空间参观与工位体验",
      assignee_role: "场地运营",
      estimated_minutes: 30,
      outputs: ["tour_feedback"],
      description: "带会员参观空间并安排一次免费工位体验",
    },
    {
      seq: 4,
      step_key: "first_match",
      title: "首次资源对接",
      assignee_role: "资源对接经理",
      estimated_minutes: 45,
      outputs: ["match_candidate", "match_note"],
      description: "按行业与主营方向推荐一次资源对接",
    },
    {
      seq: 5,
      step_key: "follow_up_30d",
      title: "入会 30 天回访",
      assignee_role: "会员运营专员",
      estimated_minutes: 15,
      outputs: ["satisfaction_score"],
      description: "第 30 天回访满意度并登记新的需求线索",
    },
  ],
  output_schema: {
    reception_note: "text",
    profile_completeness: "number",
    tour_feedback: "text",
    match_candidate: "text",
    match_note: "text",
    satisfaction_score: "number",
  },
};

/** The working copy: v1 plus the edits a user would make before publishing v2. */
export const workingTemplate: SopTemplate = {
  ...publishedTemplate,
  trigger: {
    ...publishedTemplate.trigger,
    kind: "schedule",
    schedule: {
      ...publishedTemplate.trigger.schedule,
      preset: "weekly",
      weekly_days: [1, 4],
      weekly_time: "10:30",
      cron: "30 10 * * 1,4",
      named_query: "members_renew_due_30d",
      dedupe_window_sec: 86400,
    },
  },
  steps: [
    {
      ...publishedTemplate.steps[0],
      title: "入会当日电话接待（两个工作日内完成）",
      estimated_minutes: 25,
    },
    publishedTemplate.steps[1],
    {
      ...publishedTemplate.steps[2],
      assignee_role: "空间运营",
      description: "带会员参观空间并安排一次免费工位体验，拍照留存",
    },
    publishedTemplate.steps[3],
    {
      seq: 6,
      step_key: "quarterly_review",
      title: "季度会员价值复盘",
      assignee_role: "会员运营主管",
      estimated_minutes: 40,
      outputs: ["review_summary"],
      description: "每季度复盘一次会员的使用与对接成果",
    },
  ],
};

/** A deliberately broken payload used by the import error screenshot. */
export const brokenTemplateJson = {
  schema_version: "sop.template/0.9",
  meta: { key: "Member-Onboarding", name: "", category: "未知分类", owner_role: "" },
  trigger: { kind: "scheduled", event: {}, schedule: { cron: "30 10 * *" }, manual: {} },
  steps: [
    { seq: 1, step_key: "welcome_call", title: "", assignee_role: "", estimated_minutes: 0, outputs: [], description: "" },
    { seq: 1, step_key: "profile_enrich", title: "补全会员档案", assignee_role: "", estimated_minutes: 15, outputs: ["profile_completeness"], description: "" },
    { seq: 3, step_key: "space_tour", title: "空间参观与工位体验", assignee_role: "", estimated_minutes: 30, outputs: ["tour_feedback", "tour_photo"], description: "" },
    { seq: 4, step_key: "first_match", title: "首次资源对接", assignee_role: "资源对接经理", estimated_minutes: 0, outputs: ["match_candidate"], description: "" },
    { seq: 4, step_key: "first_match", title: "首次资源对接（重复键）", assignee_role: "资源对接经理", estimated_minutes: 20, outputs: [], description: "" },
  ],
  output_schema: { profile_completeness: "number", tour_feedback: "text" },
};
