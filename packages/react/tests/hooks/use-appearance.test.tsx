import type { TAppearance } from "@tago-io/custom-widget-core";
import { cleanup, renderHook, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { useAppearance } from "../../src/hooks/use-appearance.js";
import { useUserInformation } from "../../src/hooks/use-user-information.js";
import { TagoIOProvider } from "../../src/provider/tago-io-provider.js";

const light: TAppearance = { mode: "light", variant: "default", palette: "default" };

function wrapper({ children }: { children: ReactNode }) {
  return <TagoIOProvider>{children}</TagoIOProvider>;
}

function send(appearance?: TAppearance) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { userInformation: { token: "t", language: "en", runURL: null, appearance } },
      })
    );
  });
}

describe("useAppearance", () => {
  beforeEach(() => {
    window.parent.postMessage = vi.fn();
  });

  it("returns null before the host sends one", () => {
    const { result } = renderHook(() => useAppearance(), { wrapper });
    expect(result.current).toBeNull();
  });

  it("stays null for a host that sends no appearance", () => {
    const { result } = renderHook(() => useAppearance(), { wrapper });
    send(undefined);
    expect(result.current).toBeNull();
  });

  it("returns the appearance and follows changes", () => {
    const { result } = renderHook(() => useAppearance(), { wrapper });

    send(light);
    expect(result.current).toEqual(light);

    send({ mode: "dark", variant: "night", palette: "high-contrast" });
    expect(result.current).toEqual({ mode: "dark", variant: "night", palette: "high-contrast" });
  });

  it("does not re-render when userInformation is re-sent with the same appearance", () => {
    let renders = 0;
    const { result } = renderHook(
      () => {
        renders += 1;
        return useAppearance();
      },
      { wrapper }
    );

    send(light);
    const first = result.current;
    const rendersAfterFirst = renders;
    send({ ...light });

    expect(renders).toBe(rendersAfterFirst);
    expect(result.current).toBe(first);
  });

  it("follows a later appearance message, and useUserInformation keeps the same userInformation", () => {
    const { result } = renderHook(() => ({ appearance: useAppearance(), info: useUserInformation() }), { wrapper });
    send(light);
    const { userInformation } = result.current.info;

    act(() => {
      window.dispatchEvent(new MessageEvent("message", { data: { appearance: { ...light, mode: "dark" } } }));
    });

    expect(result.current.appearance).toEqual({ ...light, mode: "dark" });
    expect(result.current.info.appearance).toEqual({ ...light, mode: "dark" });
    expect(result.current.info.userInformation).toBe(userInformation);
  });

  it("is also exposed by useUserInformation", () => {
    const { result } = renderHook(() => useUserInformation(), { wrapper });
    expect(result.current.appearance).toBeNull();

    send(light);
    expect(result.current.appearance).toEqual(light);
  });
});

describe("TagoIOProvider with the color-scheme feature", () => {
  beforeEach(() => {
    window.parent.postMessage = vi.fn();
    document.documentElement.style.colorScheme = "";
  });

  // Without it an earlier test's provider keeps listening and writes to the shared root.
  afterEach(cleanup);

  it("keeps the root color-scheme on the app's mode", () => {
    const optIn = ({ children }: { children: ReactNode }) => (
      <TagoIOProvider readyOptions={{ features: ["color-scheme"] }}>{children}</TagoIOProvider>
    );
    renderHook(() => useAppearance(), { wrapper: optIn });

    send({ ...light, mode: "dark" });
    expect(document.documentElement.style.colorScheme).toBe("dark");

    send(light);
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("leaves the root alone without the opt-in", () => {
    renderHook(() => useAppearance(), { wrapper });
    send({ ...light, mode: "dark" });
    expect(document.documentElement.style.colorScheme).toBe("");
  });

  it("leaves the root alone when no appearance arrives", () => {
    const optIn = ({ children }: { children: ReactNode }) => (
      <TagoIOProvider readyOptions={{ features: ["color-scheme"] }}>{children}</TagoIOProvider>
    );
    renderHook(() => useAppearance(), { wrapper: optIn });
    send(undefined);
    expect(document.documentElement.style.colorScheme).toBe("");
  });
});
