import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { DashboardClient } from "../../src/client/dashboard-client.js";
import { createHostWindow, dispatch, HOST_ORIGIN, setupClient } from "../helpers/host.js";

let ctx: ReturnType<typeof setupClient> | undefined;

afterEach(() => {
  ctx?.client.stop();
  ctx = undefined;
  vi.restoreAllMocks();
});

const RUN_USER = {
  type: "run_user",
  id: "64f1a2b3c4d5e6f708192a3b",
  name: "Alice",
  timezone: "America/Sao_Paulo",
  tags: [
    { key: "role", value: "admin" },
    { key: "site", value: "north" },
    { key: "site", value: "south" },
  ],
};

describe("viewer", () => {
  it("is null before the host names one", () => {
    ctx = setupClient();
    expect(ctx.client.viewer.get()).toBeNull();
  });

  it("takes the viewer the host sends and notifies", () => {
    ctx = setupClient();
    const listener = vi.fn();
    ctx.client.viewer.subscribe(listener);

    ctx.fromHost({ type: "dashboard:viewer", viewer: RUN_USER });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(ctx.client.viewer.get()).toEqual(RUN_USER);
  });

  it("takes each viewer type", () => {
    ctx = setupClient();

    ctx.fromHost({
      type: "dashboard:viewer",
      viewer: { type: "account", id: "acc-1", name: "Ana", timezone: "UTC", tags: [] },
    });
    expect(ctx.client.viewer.get()).toEqual({ type: "account", id: "acc-1", name: "Ana", timezone: "UTC", tags: [] });

    ctx.fromHost({ type: "dashboard:viewer", viewer: { ...RUN_USER, tags: null } });
    expect(ctx.client.viewer.get()).toEqual({ ...RUN_USER, tags: null });

    ctx.fromHost({ type: "dashboard:viewer", viewer: { type: "anonymous" } });
    expect(ctx.client.viewer.get()).toEqual({ type: "anonymous" });
  });

  it("follows a change, such as a tag the builder edited", () => {
    ctx = setupClient();
    const listener = vi.fn();
    ctx.client.viewer.subscribe(listener);

    ctx.fromHost({ type: "dashboard:viewer", viewer: RUN_USER });
    ctx.fromHost({ type: "dashboard:viewer", viewer: { ...RUN_USER, tags: [{ key: "role", value: "manager" }] } });

    expect(listener).toHaveBeenCalledTimes(2);
    expect(ctx.client.viewer.get()).toMatchObject({ tags: [{ key: "role", value: "manager" }] });
  });

  it("stays quiet when the same viewer arrives again, as on every ready", () => {
    ctx = setupClient();
    const listener = vi.fn();
    ctx.client.viewer.subscribe(listener);

    for (let index = 0; index < 3; index += 1) {
      ctx.fromHost({ type: "dashboard:viewer", viewer: structuredClone(RUN_USER) });
    }

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps the viewer it has when a message is malformed", () => {
    ctx = setupClient();
    ctx.fromHost({ type: "dashboard:viewer", viewer: RUN_USER });
    const listener = vi.fn();
    ctx.client.viewer.subscribe(listener);

    for (const viewer of [
      null,
      "run_user",
      { type: "support" },
      { ...RUN_USER, id: "" },
      { ...RUN_USER, id: 1 },
      { ...RUN_USER, name: null },
      { ...RUN_USER, timezone: 3 },
      { ...RUN_USER, tags: "role:admin" },
      { type: "run_user", id: "run-2", name: "Bob", timezone: "UTC" },
      { type: "account", id: "acc-1", name: "Ana", timezone: "UTC", tags: null },
    ]) {
      ctx.fromHost({ type: "dashboard:viewer", viewer });
    }

    expect(listener).not.toHaveBeenCalled();
    expect(ctx.client.viewer.get()).toEqual(RUN_USER);
  });

  it("keeps only string tag pairs, and only their key and value", () => {
    ctx = setupClient();

    ctx.fromHost({
      type: "dashboard:viewer",
      viewer: { ...RUN_USER, tags: [{ key: "role", value: "admin", extra: 1 }, { key: "n", value: 2 }, null] },
    });

    const viewer = ctx.client.viewer.get();
    expect(viewer?.type === "run_user" ? viewer.tags : undefined).toEqual([{ key: "role", value: "admin" }]);
  });

  it("sends nothing about an anonymous viewer but its type", () => {
    ctx = setupClient();
    ctx.fromHost({ type: "dashboard:viewer", viewer: { type: "anonymous", id: "x", name: "Test" } });
    expect(ctx.client.viewer.get()).toEqual({ type: "anonymous" });
  });

  it("hands out a frozen viewer, tags included", () => {
    ctx = setupClient();
    ctx.fromHost({ type: "dashboard:viewer", viewer: RUN_USER });

    const viewer = ctx.client.viewer.get();
    if (viewer?.type !== "run_user" || !viewer.tags) throw new Error("expected a Run user with tags");
    expect(Object.isFrozen(viewer)).toBe(true);
    expect(Object.isFrozen(viewer.tags)).toBe(true);
    expect(Object.isFrozen(viewer.tags[0])).toBe(true);
  });

  it("accepts the viewer only from the host window", () => {
    ctx = setupClient();
    const listener = vi.fn();
    ctx.client.viewer.subscribe(listener);

    // The shell's own window (an extension), and a child frame of the shell.
    dispatch(
      { type: "dashboard:viewer", viewer: { type: "account", id: "forged", name: "x", timezone: "UTC", tags: [] } },
      { source: window }
    );
    dispatch(
      { type: "dashboard:viewer", viewer: { type: "account", id: "forged", name: "x", timezone: "UTC", tags: [] } },
      { source: {} as Window }
    );

    expect(listener).not.toHaveBeenCalled();
    expect(ctx.client.viewer.get()).toBeNull();
  });

  it("ignores a viewer from an origin outside allowedOrigins", () => {
    ctx = setupClient({ allowedOrigins: [HOST_ORIGIN] });

    ctx.fromHost({ type: "dashboard:viewer", viewer: RUN_USER }, "https://evil.example");
    expect(ctx.client.viewer.get()).toBeNull();

    ctx.fromHost({ type: "dashboard:viewer", viewer: RUN_USER }, HOST_ORIGIN);
    expect(ctx.client.viewer.get()).toEqual(RUN_USER);
  });

  it("ignores a viewer when opened standalone, where the target is the page itself", () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const client = new DashboardClient();
    client.start();

    try {
      dispatch({ type: "dashboard:viewer", viewer: RUN_USER }, { source: window });
      expect(client.viewer.get()).toBeNull();
    } finally {
      client.stop();
    }
  });

  it("gives each client its own viewer object", () => {
    const { hostWindow } = createHostWindow();
    const first = new DashboardClient({ targetWindow: hostWindow });
    const second = new DashboardClient({ targetWindow: hostWindow });
    first.start();
    second.start();

    try {
      dispatch({ type: "dashboard:viewer", viewer: RUN_USER }, { source: hostWindow });

      expect(first.viewer.get()).toEqual(RUN_USER);
      expect(second.viewer.get()).toEqual(RUN_USER);
      expect(first.viewer.get()).not.toBe(second.viewer.get());
    } finally {
      first.stop();
      second.stop();
    }
  });

  it("keeps the viewer across stop() and start(), since the host sends it again on the next ready", () => {
    ctx = setupClient();
    ctx.fromHost({ type: "dashboard:viewer", viewer: RUN_USER });
    const listener = vi.fn();
    ctx.client.viewer.subscribe(listener);

    ctx.client.stop();
    ctx.client.start();
    ctx.fromHost({ type: "dashboard:viewer", viewer: RUN_USER });

    expect(listener).not.toHaveBeenCalled();
    expect(ctx.client.viewer.get()).toEqual(RUN_USER);
  });

  it("stops notifying after unsubscribe", () => {
    ctx = setupClient();
    const listener = vi.fn();
    const unsubscribe = ctx.client.viewer.subscribe(listener);
    unsubscribe();

    ctx.fromHost({ type: "dashboard:viewer", viewer: RUN_USER });

    expect(listener).not.toHaveBeenCalled();
  });
});
