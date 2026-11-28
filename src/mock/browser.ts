import { setupWorker } from "msw/browser";
import { handlers } from "./handlers";

/** Browser side service worker used by the dev server and the preview build. */
export const worker = setupWorker(...handlers);

export async function startMockServer(): Promise<boolean> {
  try {
    await worker.start({ onUnhandledRequest: "bypass", quiet: true });
    return true;
  } catch {
    // No service worker available: the API client falls back to the in-process
    // mock backend, so the UI still works.
    return false;
  }
}
