import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { DashboardClient } from "../../src/client/dashboard-client.js";
import type { TDashboardOpenParams } from "../../src/types/index.js";
import { setupClient } from "../helpers/host.js";

const DASHBOARD_ID = "6b23efd3212441000b6029d2";

let ctx: ReturnType<typeof setupClient> | undefined;

// Calls left in flight are aborted by stop() in afterEach; these tests only read what was posted.

afterEach(() => {
  ctx?.client.stop();
  ctx = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("dashboard.open", () => {
  it("posts the dashboard ID and params and resolves once the host answers", async () => {
    ctx = setupClient();
    const promise = ctx.client.dashboard.open(DASHBOARD_ID, { facility: "abc" });

    const request = ctx.requests()[0];
    expect(request.op).toBe("dashboard.open");
    expect(request.payload).toEqual({ dashboard_id: DASHBOARD_ID, params: { facility: "abc" } });

    ctx.respondOk({});
    await expect(promise).resolves.toBeUndefined();
  });

  it("leaves params out when there are none to send", async () => {
    ctx = setupClient();
    ctx.client.dashboard.open(DASHBOARD_ID).catch(() => undefined);
    ctx.client.dashboard.open(DASHBOARD_ID, {}).catch(() => undefined);
    ctx.client.dashboard.open(DASHBOARD_ID, { facility: undefined }).catch(() => undefined);

    for (const request of ctx.requests()) {
      expect(request.payload).toEqual({ dashboard_id: DASHBOARD_ID });
    }
  });

  it("keeps a __proto__ key as a key", async () => {
    ctx = setupClient();
    const params = JSON.parse('{"__proto__": "x", "site": "a"}') as TDashboardOpenParams;
    ctx.client.dashboard.open(DASHBOARD_ID, params).catch(() => undefined);

    const sent = (ctx.requests()[0].payload as { params: Record<string, string> }).params;
    expect(Object.keys(sent).sort()).toEqual(["__proto__", "site"]);
  });

  it("never shares a request between two opens", () => {
    ctx = setupClient();
    ctx.client.dashboard.open(DASHBOARD_ID, { facility: "abc" }).catch(() => undefined);
    ctx.client.dashboard.open(DASHBOARD_ID, { facility: "abc" }).catch(() => undefined);

    expect(ctx.requests()).toHaveLength(2);
  });

  it.each([
    ["a missing ID", undefined],
    ["a path in place of the ID", "../settings"],
    ["a 23-character ID", DASHBOARD_ID.slice(1)],
  ])("refuses %s locally with bad_request", async (_label, dashboardID) => {
    ctx = setupClient();
    await expect(ctx.client.dashboard.open(dashboardID as string)).rejects.toMatchObject({
      code: "bad_request",
      op: "dashboard.open",
    });
    expect(ctx.requests()).toHaveLength(0);
  });

  it.each([
    ["a number value", { facility: 1 }, 'Param "facility" must be a string'],
    ["a nested object", { facility: { id: "abc" } }, 'Param "facility" must be a string'],
    ["a URLSearchParams", new URLSearchParams("facility=abc"), "Object.fromEntries(params)"],
  ])("refuses %s locally with bad_request", async (_label, params, message) => {
    ctx = setupClient();
    const promise = ctx.client.dashboard.open(DASHBOARD_ID, params as unknown as TDashboardOpenParams);

    await expect(promise).rejects.toMatchObject({ code: "bad_request", op: "dashboard.open" });
    await expect(promise).rejects.toThrow(message);
    expect(ctx.requests()).toHaveLength(0);
  });

  it.each(["not_found", "forbidden", "bad_request", "unknown_op"])("forwards the host's %s", async (code) => {
    ctx = setupClient();
    const promise = ctx.client.dashboard.open(DASHBOARD_ID);

    ctx.respondError(code, "refused");
    await expect(promise).rejects.toMatchObject({ code, op: "dashboard.open", message: "refused" });
  });

  it("says the dashboard may have opened when the host never answers", async () => {
    vi.useFakeTimers();
    ctx = setupClient({ timeoutMs: 1000 });
    const promise = ctx.client.dashboard.open(DASHBOARD_ID);
    const settled = expect(promise).rejects.toMatchObject({ code: "no_response", op: "dashboard.open" });

    await vi.advanceTimersByTimeAsync(1000);
    await settled;
    await expect(promise).rejects.toThrow("The host may still have opened the dashboard.");
  });

  it("fails fast with no_host when the page is not embedded", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const client = new DashboardClient({ targetWindow: null });
    client.start();

    await expect(client.dashboard.open(DASHBOARD_ID)).rejects.toMatchObject({ code: "no_host" });
    client.stop();
  });
});
