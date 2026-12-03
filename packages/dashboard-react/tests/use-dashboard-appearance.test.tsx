import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, onTestFinished } from "vite-plus/test";

import { useDashboardAppearance } from "../src/hooks/use-dashboard-appearance.js";
import { createHarness } from "./helpers/harness.js";

describe("useDashboardAppearance", () => {
  it("starts from the URL's mode with the default variant and palette", () => {
    window.history.replaceState(null, "", "?theme=dark");
    onTestFinished(() => window.history.replaceState(null, "", window.location.pathname));

    const harness = createHarness();
    const { result } = renderHook(() => useDashboardAppearance(), { wrapper: harness.wrapper });

    expect(result.current).toEqual({ mode: "dark", variant: "default", palette: "default" });
  });

  it("follows the host", async () => {
    const harness = createHarness();
    const { result } = renderHook(() => useDashboardAppearance(), { wrapper: harness.wrapper });

    harness.fromHost({ type: "dashboard:theme", theme: "dark", variant: "night", palette: "classic" });

    await waitFor(() => expect(result.current).toEqual({ mode: "dark", variant: "night", palette: "classic" }));
  });

  it("keeps the same object when the host repeats the appearance", async () => {
    const harness = createHarness();
    const { result } = renderHook(() => useDashboardAppearance(), { wrapper: harness.wrapper });

    harness.fromHost({ type: "dashboard:theme", theme: "dark", variant: "night", palette: "classic" });
    await waitFor(() => expect(result.current.mode).toBe("dark"));
    const first = result.current;

    harness.fromHost({ type: "dashboard:theme", theme: "dark", variant: "night", palette: "classic" });
    await Promise.resolve();

    expect(result.current).toBe(first);
  });
});
