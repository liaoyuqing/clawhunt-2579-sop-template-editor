// MSW handlers. Each handler delegates to the in-process mock backend so the
// browser and the test runner observe exactly the same responses.

import { http, HttpResponse } from "msw";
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
} from "./backend";
import { TEMPLATE_ID } from "./fixtures";

export const handlers = [
  http.get("/api/sop/event-catalog", () => HttpResponse.json(getEventCatalog())),
  http.get("/api/sop/business-objects", () => HttpResponse.json(getBusinessObjects())),
  http.get("/api/sop/named-queries", () => HttpResponse.json(getNamedQueries())),
  http.get(`/api/sop/templates/${TEMPLATE_ID}`, () => HttpResponse.json(getTemplateRecord())),
  http.get(`/api/sop/templates/${TEMPLATE_ID}/published`, () => HttpResponse.json(getPublishedTemplate())),
  http.post("/api/sop/templates/diff", async ({ request }) => {
    const body = (await request.json()) as { template?: unknown };
    return HttpResponse.json(getDiff((body.template ?? {}) as never));
  }),
  http.post("/api/sop/templates/dry-run", async ({ request }) => {
    const body = (await request.json()) as { trigger?: unknown };
    return HttpResponse.json(computeDryRun((body.trigger ?? {}) as never));
  }),
  http.post("/api/sop/templates/lint", async ({ request }) => {
    const body = (await request.json()) as { template?: unknown };
    return HttpResponse.json(runServerLint(body.template));
  }),
  http.post(`/api/sop/templates/${TEMPLATE_ID}/publish`, async ({ request }) => {
    const body = (await request.json()) as { release_notes?: string; template?: unknown };
    return HttpResponse.json(
      publishTemplate({ release_notes: body.release_notes ?? "", template: body.template as never }),
    );
  }),
];
