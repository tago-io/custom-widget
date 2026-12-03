import { afterEach, describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import { createHostWindow, dispatch, setupClient } from "../helpers/host.js";

let ctx: ReturnType<typeof setupClient> | undefined;

afterEach(() => {
  ctx?.client.stop();
  ctx = undefined;
  vi.restoreAllMocks();
});

describe("appearance", () => {
  it("starts from the URL's mode with the default variant and palette", () => {
    window.history.replaceState(null, "", "?theme=dark");
    onTestFinished(() => window.history.replaceState(null, "", window.location.pathname));

    ctx = setupClient();

    expect(ctx.client.appearance.get()).toEqual({ mode: "dark", variant: "default", palette: "default" });
    expect(ctx.client.theme.get()).toBe("dark");
  });

  it("takes mode, variant and palette from the host and notifies", () => {
    ctx = setupClient();
    const listener = vi.fn();
    ctx.client.appearance.subscribe(listener);

    ctx.fromHost({ type: "dashboard:theme", theme: "dark", variant: "night", palette: "eye-comfort" });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(ctx.client.appearance.get()).toEqual({ mode: "dark", variant: "night", palette: "eye-comfort" });
  });

  it("follows an older host that sends only the theme", () => {
    ctx = setupClient();
    ctx.fromHost({ type: "dashboard:theme", theme: "dark" });
    expect(ctx.client.appearance.get()).toEqual({ mode: "dark", variant: "default", palette: "default" });
  });

  it("falls back to the default palette for one it does not know", () => {
    ctx = setupClient();
    ctx.fromHost({ type: "dashboard:theme", theme: "dark", variant: "x", palette: "neon" });
    expect(ctx.client.appearance.get().palette).toBe("default");
  });

  it("notifies when only the variant or the palette changes", () => {
    ctx = setupClient();
    const listener = vi.fn();
    ctx.client.appearance.subscribe(listener);

    ctx.fromHost({ type: "dashboard:theme", theme: "light", variant: "a", palette: "default" });
    ctx.fromHost({ type: "dashboard:theme", theme: "light", variant: "a", palette: "classic" });

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("stays quiet, and keeps the same object, when the host repeats the appearance", () => {
    ctx = setupClient();
    ctx.fromHost({ type: "dashboard:theme", theme: "dark", variant: "night", palette: "classic" });
    const before = ctx.client.appearance.get();
    const listener = vi.fn();
    ctx.client.appearance.subscribe(listener);

    ctx.fromHost({ type: "dashboard:theme", theme: "dark", variant: "night", palette: "classic" });

    expect(listener).not.toHaveBeenCalled();
    expect(ctx.client.appearance.get()).toBe(before);
  });

  it("ignores a message that did not come from the host window", () => {
    ctx = setupClient();
    const listener = vi.fn();
    ctx.client.appearance.subscribe(listener);

    dispatch(
      { type: "dashboard:theme", theme: "dark", variant: "night", palette: "classic" },
      { source: createHostWindow().hostWindow }
    );

    expect(listener).not.toHaveBeenCalled();
    expect(ctx.client.appearance.get().mode).toBe("light");
  });

  it("has both values new when either store notifies", () => {
    ctx = setupClient();
    const seen: unknown[] = [];
    ctx.client.theme.subscribe(() => seen.push(["theme", ctx?.client.appearance.get().variant]));
    ctx.client.appearance.subscribe(() => seen.push(["appearance", ctx?.client.theme.get()]));

    ctx.fromHost({ type: "dashboard:theme", theme: "dark", variant: "night", palette: "classic" });

    expect(seen).toEqual([
      ["theme", "night"],
      ["appearance", "dark"],
    ]);
  });

  it("keeps the theme store on the mode alone", () => {
    ctx = setupClient();
    ctx.fromHost({ type: "dashboard:theme", theme: "dark", variant: "night", palette: "classic" });
    expect(ctx.client.theme.get()).toBe("dark");
  });
});
