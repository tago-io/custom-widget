import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { WidgetStore } from "../../src/store/widget-store.js";
import type { TAppearance, TReadyOptions } from "../../src/types/index.js";

const dark: TAppearance = { mode: "dark", variant: "default", palette: "default" };
const light: TAppearance = { mode: "light", variant: "default", palette: "default" };

function send(appearance?: unknown) {
  const userInformation = { token: "t", language: "en", runURL: null, appearance };
  window.dispatchEvent(new MessageEvent("message", { data: { userInformation } }));
}

type Posted = { loaded?: boolean; method?: string; colorScheme?: string | null; pageID?: string };

function posted(): Posted[] {
  return vi.mocked(window.parent.postMessage).mock.calls.map(([message]) => message as Posted);
}

/** The color-scheme reports posted to the host. */
function reports() {
  return posted().filter((message) => message.method === "report-color-scheme");
}

/** The `loaded` handshakes posted to the host. */
function handshakes() {
  return posted().filter((message) => message.loaded);
}

describe("color-scheme opt-in", () => {
  let store: WidgetStore;

  beforeEach(() => {
    window.parent.postMessage = vi.fn() as typeof window.parent.postMessage;
    document.documentElement.style.colorScheme = "";
  });

  afterEach(() => {
    store.destroy();
    document.documentElement.style.colorScheme = "";
  });

  function start(readyOptions?: TReadyOptions) {
    store = new WidgetStore({ readyOptions });
    store.initialize();
  }

  it("sets the root color-scheme to the mode and follows changes", () => {
    start({ features: ["color-scheme"] });

    send(dark);
    expect(document.documentElement.style.colorScheme).toBe("dark");

    send(light);
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("applies through ready() as well", () => {
    store = new WidgetStore();
    store.ready({ features: ["viewport", "color-scheme"] });

    send(dark);

    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("leaves the root alone when the widget did not opt in", () => {
    start({ features: ["viewport"] });
    send(dark);
    expect(document.documentElement.style.colorScheme).toBe("");
  });

  it("leaves the root alone when the host sends no appearance", () => {
    start({ features: ["color-scheme"] });
    send(undefined);
    expect(document.documentElement.style.colorScheme).toBe("");
  });

  it("writes nothing else on the root", () => {
    start({ features: ["color-scheme"] });
    send(dark);
    expect(document.documentElement.getAttribute("style")).toBe("color-scheme: dark;");
  });

  it("ready() with no argument posts a bare loaded message", () => {
    store = new WidgetStore();
    store.ready();
    expect(window.parent.postMessage).toHaveBeenCalledWith({ loaded: true }, "*");
  });

  it("does not opt in for a string or a non-string entry, as the host rejects both", () => {
    store = new WidgetStore();
    store.ready({ features: "color-scheme" as unknown as TReadyOptions["features"] });
    send(dark);
    expect(document.documentElement.style.colorScheme).toBe("");

    store.ready({ features: ["color-scheme", 1] as unknown as TReadyOptions["features"] });
    send(dark);
    expect(document.documentElement.style.colorScheme).toBe("");
  });

  it("applies at once when ready() opts in after the appearance arrived", () => {
    store = new WidgetStore();
    send(dark);
    expect(document.documentElement.style.colorScheme).toBe("");

    store.ready({ features: ["color-scheme"] });

    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("clears the root color-scheme the SDK set when a later ready() drops the opt-in", () => {
    start({ features: ["color-scheme"] });
    send(dark);
    expect(document.documentElement.style.colorScheme).toBe("dark");

    store.ready({ features: ["viewport"] });

    expect(document.documentElement.style.colorScheme).toBe("");
    send(light);
    expect(document.documentElement.style.colorScheme).toBe("");
  });

  it("tells the host each scheme it put on the root, after putting it there", () => {
    const rootAtPost: string[] = [];
    vi.mocked(window.parent.postMessage).mockImplementation((message: unknown) => {
      if ((message as { method?: string }).method === "report-color-scheme") {
        rootAtPost.push(document.documentElement.style.colorScheme);
      }
    });
    start({ features: ["color-scheme"] });

    send(dark);
    send(light);

    expect(reports()).toEqual([
      { method: "report-color-scheme", colorScheme: "dark" },
      { method: "report-color-scheme", colorScheme: "light" },
    ]);
    expect(rootAtPost).toEqual(["dark", "light"]);
  });

  it("reports nothing when the widget did not opt in or the opt-in was dropped", () => {
    start({ features: ["viewport"] });
    send(dark);
    expect(reports()).toEqual([]);

    store.ready({ features: ["color-scheme"] });
    expect(reports()).toEqual([{ method: "report-color-scheme", colorScheme: "dark" }]);

    store.ready({ features: ["viewport"] });
    send(light);
    expect(reports()).toHaveLength(1);
  });

  it("leaves a color-scheme the widget set itself when it never opted in", () => {
    document.documentElement.style.colorScheme = "light dark";
    store = new WidgetStore();
    store.ready({ features: ["viewport"] });
    expect(document.documentElement.style.colorScheme).toBe("light dark");
  });

  it("tells the host at each opted-in ready() which scheme the root shows", () => {
    start({ features: ["color-scheme"] });
    const pageID = handshakes().at(-1)?.pageID;
    expect(pageID).toEqual(expect.any(String));
    expect(handshakes().at(-1)).toEqual({ loaded: true, features: ["color-scheme"], colorScheme: null, pageID });

    send(dark);
    store.ready({ features: ["color-scheme"] });
    expect(handshakes().at(-1)).toEqual({ loaded: true, features: ["color-scheme"], colorScheme: "dark", pageID });

    store.ready({ features: ["viewport"] });
    expect(handshakes().at(-1)).toEqual({ loaded: true, features: ["viewport"] });
  });

  it("takes back the reported scheme when the page leaves", () => {
    start({ features: ["color-scheme"] });
    send(dark);

    window.dispatchEvent(new Event("pagehide"));

    // Delivered once the page is gone, with no source: the page ID from the handshake names the iframe.
    expect(reports().at(-1)).toEqual({
      method: "report-color-scheme",
      colorScheme: null,
      pageID: handshakes()[0]?.pageID,
    });
  });

  it("reports the root's scheme again when the page comes back from the back-forward cache", () => {
    start({ features: ["color-scheme"] });
    send(dark);
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    vi.mocked(window.parent.postMessage).mockClear();

    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));

    expect(reports()).toEqual([{ method: "report-color-scheme", colorScheme: "dark" }]);
  });

  it("reports nothing again on a pageshow that is not a restore, or with no scheme from the SDK", () => {
    start({ features: ["color-scheme"] });
    send(dark);
    vi.mocked(window.parent.postMessage).mockClear();
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
    expect(reports()).toEqual([]);

    store.ready({ features: ["viewport"] });
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    expect(reports()).toEqual([]);
  });

  it("starts a store that replaces another from the scheme the last one left on the root", () => {
    start({ features: ["color-scheme"] });
    send(dark);
    const pageID = handshakes()[0]?.pageID;
    store.destroy();

    start({ features: ["color-scheme"] });

    expect(handshakes().at(-1)).toEqual({ loaded: true, features: ["color-scheme"], colorScheme: "dark", pageID });
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("clears the scheme a replaced store left on the root when the new one does not opt in", () => {
    start({ features: ["color-scheme"] });
    send(dark);
    store.destroy();

    start({ features: ["viewport"] });

    expect(document.documentElement.style.colorScheme).toBe("");
  });

  it("takes the scheme back as the page leaves after its store is destroyed", () => {
    start({ features: ["color-scheme"] });
    send(dark);
    const pageID = handshakes()[0]?.pageID;
    store.destroy();

    window.dispatchEvent(new Event("pagehide"));

    expect(reports().at(-1)).toEqual({ method: "report-color-scheme", colorScheme: null, pageID });
  });

  it("posts nothing and leaves the root alone on a ready() after destroy(), until initialize()", () => {
    // A constant, as a widget would hoist it: the type takes a readonly list.
    const OPT_IN = { features: ["color-scheme"] } as const;
    start({ features: ["viewport"] });
    send(dark);
    store.destroy();
    vi.mocked(window.parent.postMessage).mockClear();

    store.ready(OPT_IN);

    expect(posted()).toEqual([]);
    expect(document.documentElement.style.colorScheme).toBe("");

    store.initialize();
    expect(handshakes()).toEqual([{ loaded: true, features: ["viewport"] }]);
  });

  it("takes nothing back when the page leaves with no scheme from the SDK on its root", () => {
    start({ features: ["viewport"] });
    send(dark);
    window.dispatchEvent(new Event("pagehide"));
    expect(reports()).toEqual([]);

    store.ready({ features: ["color-scheme"] });
    store.ready({ features: ["viewport"] });
    vi.mocked(window.parent.postMessage).mockClear();
    window.dispatchEvent(new Event("pagehide"));
    expect(reports()).toEqual([]);
  });
});

describe("the page ID", () => {
  it("is made when a widget first opts in, not when the SDK loads", async () => {
    const randomUUID = vi.spyOn(globalThis.crypto, "randomUUID");
    vi.resetModules();
    const { WidgetStore: FreshStore } = await import("../../src/store/widget-store.js");
    expect(randomUUID).not.toHaveBeenCalled();

    window.parent.postMessage = vi.fn() as typeof window.parent.postMessage;
    const fresh = new FreshStore();
    fresh.ready({ features: ["color-scheme"] });
    fresh.destroy();

    expect(randomUUID).toHaveBeenCalledTimes(1);
    randomUUID.mockRestore();
  });
});

describe("appearance from the host", () => {
  let store: WidgetStore;

  beforeEach(() => {
    window.parent.postMessage = vi.fn() as typeof window.parent.postMessage;
    store = new WidgetStore();
    store.initialize();
  });

  afterEach(() => {
    store.destroy();
    document.documentElement.style.colorScheme = "";
  });

  it("keeps a valid appearance as sent, apart from userInformation", () => {
    send({ mode: "dark", variant: "qaNight", palette: "eye-comfort" });

    expect(store.getSnapshot().appearance).toEqual({ mode: "dark", variant: "qaNight", palette: "eye-comfort" });
    expect(store.getSnapshot().userInformation).toEqual({ token: "t", language: "en", runURL: null });
  });

  it("reads a palette or variant the types do not promise as default", () => {
    send({ mode: "light", variant: 7, palette: "future-palette" });

    expect(store.getSnapshot().appearance).toEqual({ mode: "light", variant: "default", palette: "default" });
  });

  it.each([undefined, null, "dark", { mode: "system", variant: "default", palette: "default" }])(
    "drops an appearance without a light or dark mode: %o",
    (appearance) => {
      store.ready({ features: ["color-scheme"] });
      send(appearance);

      const { userInformation, appearance: kept } = store.getSnapshot();
      expect(userInformation?.token).toBe("t");
      expect(userInformation).not.toHaveProperty("appearance");
      expect(kept).toBeNull();
      expect(document.documentElement.style.colorScheme).toBe("");
    }
  );

  it("follows a later appearance message and leaves userInformation as the handshake sent it", () => {
    store.ready({ features: ["color-scheme"] });
    send(light);
    const { userInformation } = store.getSnapshot();

    window.dispatchEvent(new MessageEvent("message", { data: { appearance: dark } }));

    expect(store.getSnapshot().appearance).toEqual(dark);
    expect(store.getSnapshot().userInformation).toBe(userInformation);
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("keeps the same appearance object for a repeat with the same values", () => {
    send(dark);
    const first = store.getSnapshot().appearance;

    window.dispatchEvent(new MessageEvent("message", { data: { appearance: { ...dark } } }));
    send({ ...dark });

    expect(store.getSnapshot().appearance).toBe(first);
  });

  it("keeps the last appearance, and the root on it, when a message brings none", () => {
    store.ready({ features: ["color-scheme"] });
    send(dark);

    send(undefined);
    window.dispatchEvent(new MessageEvent("message", { data: { appearance: { mode: "system" } } }));

    expect(store.getSnapshot().appearance).toEqual(dark);
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });
});
