// Thin API client for the SOP endpoints.
//
// Contract (all responses are JSON):
//   GET  /api/sop/event-catalog                 -> { items: EventCatalogItem[] }
//   GET  /api/sop/business-objects              -> { items: BusinessObject[] }
//   GET  /api/sop/named-queries                 -> { items: NamedQuery[] }
//   GET  /api/sop/templates/{id}                -> TemplateRecord
//   GET  /api/sop/templates/{id}/published      -> { published_version, template }
//   POST /api/sop/templates/diff   { template } -> TemplateDiff
//   POST /api/sop/templates/dry-run { trigger } -> DryRunResult
//   POST /api/sop/templates/lint   { template } -> { errors, warnings }
//   POST /api/sop/templates/{id}/publish { release_notes, template } -> publish receipt
//
// When the MSW service worker is not running (plain `vite preview` without
// msw, or a test that mocks nothing) every call falls back to the in-process
// mock backend, so the editor never needs a live server.

import type {
  BusinessObject,
  DryRunResult,
  EventCatalogItem,
  LintResult,
  NamedQuery,
  SopTemplate,
  TemplateDiff,
  TemplateRecord,
  TriggerConfig,
} from "../types/sop";
import {
  computeDryRun,
  getBusinessObjects,
  getDiff,
  getEventCatalog,
  getNamedQueries,
  getPublishedTemplate,
  getTemplateRecord,
  publishTemplate,
  runServerLint,
} from "../mock/backend";
import { TEMPLATE_ID } from "../mock/fixtures";

export const BASE_URL = import.meta.env?.VITE_SOP_API_BASE ?? "";

/** Set to true once the MSW worker reported success; see main.tsx. */
let mockServerActive = false;

export function setMockServerActive(active: boolean): void {
  mockServerActive = active;
}

export function isMockServerActive(): boolean {
  return mockServerActive;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  if (!response.ok) {
    throw new Error(`请求失败：${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
}

async function withFallback<T>(call: () => Promise<T>, fallback: () => T): Promise<T> {
  if (!mockServerActive) return fallback();
  try {
    return await call();
  } catch {
    return fallback();
  }
}

export function fetchEventCatalog(): Promise<{ items: EventCatalogItem[] }> {
  return withFallback(
    () => request<{ items: EventCatalogItem[] }>("/api/sop/event-catalog"),
    getEventCatalog,
  );
}

export function fetchBusinessObjects(): Promise<{ items: BusinessObject[] }> {
  return withFallback(
    () => request<{ items: BusinessObject[] }>("/api/sop/business-objects"),
    getBusinessObjects,
  );
}

export function fetchNamedQueries(): Promise<{ items: NamedQuery[] }> {
  return withFallback(
    () => request<{ items: NamedQuery[] }>("/api/sop/named-queries"),
    getNamedQueries,
  );
}

export function fetchTemplateRecord(): Promise<TemplateRecord> {
  return withFallback(
    () => request<TemplateRecord>(`/api/sop/templates/${TEMPLATE_ID}`),
    getTemplateRecord,
  );
}

export function fetchPublishedTemplate(): Promise<{ published_version: number; template: SopTemplate }> {
  return withFallback(
    () => request<{ published_version: number; template: SopTemplate }>(`/api/sop/templates/${TEMPLATE_ID}/published`),
    getPublishedTemplate,
  );
}

export function fetchDiff(template: SopTemplate): Promise<TemplateDiff> {
  return withFallback(
    () =>
      request<TemplateDiff>("/api/sop/templates/diff", {
        method: "POST",
        body: JSON.stringify({ template }),
      }),
    () => getDiff(template),
  );
}

export function runDryRun(trigger: TriggerConfig): Promise<DryRunResult> {
  return withFallback(
    () =>
      request<DryRunResult>("/api/sop/templates/dry-run", {
        method: "POST",
        body: JSON.stringify({ trigger }),
      }),
    () => computeDryRun(trigger),
  );
}

export function runLint(template: unknown): Promise<LintResult> {
  return withFallback(
    () =>
      request<LintResult>("/api/sop/templates/lint", {
        method: "POST",
        body: JSON.stringify({ template }),
      }),
    () => runServerLint(template),
  );
}

export function publish(template: SopTemplate, releaseNotes: string) {
  return withFallback(
    () =>
      request<ReturnType<typeof publishTemplate>>(`/api/sop/templates/${TEMPLATE_ID}/publish`, {
        method: "POST",
        body: JSON.stringify({ release_notes: releaseNotes, template }),
      }),
    () => publishTemplate({ release_notes: releaseNotes, template }),
  );
}
