import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { useDashboardViewer } from "../src/hooks/use-dashboard-viewer.js";
import { createHarness } from "./helpers/harness.js";

// Globals are off, so Testing Library cannot register its own cleanup; a leaked provider would keep
// a live client listening to every later test's messages.
afterEach(() => {
  cleanup();
});

const RUN_USER = {
  type: "run_user",
  id: "6adf8d04590809000b5ee261",
  name: "Alice",
  timezone: "America/Sao_Paulo",
  tags: [{ key: "role", value: "admin" }],
};

function useViewerWithRenderCount() {
  const viewer = useDashboardViewer();
  const renders = useRef(0);
  renders.current += 1;
  return { viewer, renders: renders.current };
}

describe("useDashboardViewer", () => {
  it("is null until the host names the viewer", async () => {
    const harness = createHarness();
    const { result } = renderHook(() => useDashboardViewer(), { wrapper: harness.wrapper });

    expect(result.current).toBeNull();
    harness.fromHost({ type: "dashboard:viewer", viewer: RUN_USER });
    await waitFor(() => expect(result.current).toEqual(RUN_USER));
  });

  it("follows a change without a reload", async () => {
    const harness = createHarness();
    const { result } = renderHook(() => useDashboardViewer(), { wrapper: harness.wrapper });

    harness.fromHost({ type: "dashboard:viewer", viewer: RUN_USER });
    await waitFor(() => expect(result.current).toEqual(RUN_USER));

    harness.fromHost({ type: "dashboard:viewer", viewer: { ...RUN_USER, tags: [{ key: "role", value: "manager" }] } });
    await waitFor(() => expect(result.current).toMatchObject({ tags: [{ key: "role", value: "manager" }] }));
  });

  it("does not re-render when the host repeats the same viewer", async () => {
    const harness = createHarness();
    const { result } = renderHook(() => useViewerWithRenderCount(), { wrapper: harness.wrapper });

    harness.fromHost({ type: "dashboard:viewer", viewer: RUN_USER });
    await waitFor(() => expect(result.current.viewer).toEqual(RUN_USER));
    const afterChange = result.current.renders;

    harness.fromHost({ type: "dashboard:viewer", viewer: { ...RUN_USER } });
    harness.fromHost({ type: "dashboard:theme", theme: "dark" });
    await Promise.resolve();

    expect(result.current.renders).toBe(afterChange);
  });
});
