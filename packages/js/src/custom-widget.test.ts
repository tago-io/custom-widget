import type { TEndpointCallResult, TRealtimeData } from "@tago-io/custom-widget-core";
import { afterEach, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from "vite-plus/test";

import {
  closeModal,
  editResourceData,
  onError,
  onRealtime,
  onStart,
  onSyncAppearance,
  onSyncUserInformation,
  runAnalysis,
  sendData,
} from "./custom-widget";

const mockRandomUUID = vi.fn(() => "staticKey");

Object.defineProperty(globalThis.crypto, "randomUUID", {
  value: mockRandomUUID,
  writable: true,
  configurable: true,
});

const mockOnStartCallback = vi.fn();
const mockOnErrorCallback = vi.fn();
const mockOnRealtimeCallback = vi.fn();

const mockWidget = {
  dashboard: "dashboardId",
  id: "widgetId",
  display: { variables: [{ variable: "some_variable", origin: { id: "widgetDeviceId", bucket: "widgetBucketId" } }] },
};

function simulateMessage(data: Record<string, unknown>) {
  window.dispatchEvent(new MessageEvent("message", { data }));
}

describe("message handling via store", () => {
  beforeAll(() => {
    onStart(mockOnStartCallback);
    onRealtime(mockOnRealtimeCallback);
    onError(mockOnErrorCallback);
  });

  beforeEach(() => {
    mockOnStartCallback.mockClear();
    mockOnErrorCallback.mockClear();
    mockOnRealtimeCallback.mockClear();
  });

  it("calls the start callback when receiving widget configuration", () => {
    simulateMessage({ widget: mockWidget });

    expect(mockOnStartCallback).toHaveBeenCalledWith(mockWidget);
    expect(mockOnRealtimeCallback).not.toHaveBeenCalled();
    expect(mockOnErrorCallback).not.toHaveBeenCalled();
  });

  it("calls the realtime callback when receiving realtime data", () => {
    const mockRealtimeData: TRealtimeData[] = [
      {
        data: { variable: ["some_variable"], origin: "deviceId", bucket: "bucketId" },
        result: [
          {
            id: "dataId",
            variable: "some_variable",
            device: "deviceId",
            bucket: "bucketId",
            time: "timestamp",
            value: "some value",
          },
        ],
      },
    ];

    simulateMessage({ realtime: mockRealtimeData });

    expect(mockOnStartCallback).not.toHaveBeenCalled();
    expect(mockOnRealtimeCallback).toHaveBeenCalled();
    expect(mockOnErrorCallback).not.toHaveBeenCalled();
  });

  it("calls the error callback when receiving a false status", () => {
    simulateMessage({ status: false, message: "Something went wrong", key: "err1" });

    expect(mockOnStartCallback).not.toHaveBeenCalled();
    expect(mockOnRealtimeCallback).not.toHaveBeenCalled();
    expect(mockOnErrorCallback).toHaveBeenCalled();
  });
});

describe("sendData", () => {
  const mockPostMessage = vi.fn();

  beforeAll(() => {
    window.parent.postMessage = mockPostMessage;
    onStart(mockOnStartCallback);
    onError(mockOnErrorCallback);
  });

  beforeEach(() => {
    window.TagoIO.autoFill = true;
    mockOnStartCallback.mockClear();
    mockOnErrorCallback.mockClear();
    mockPostMessage.mockClear();
  });

  it("throws when autoFill is disabled and records lack origin", () => {
    window.TagoIO.autoFill = false;

    expect(() => {
      void sendData({ id: "r1", variable: "temp", value: 42, time: "t1" } as never);
    }).toThrow("origin");
  });

  it("sends data with auto-fill disabled and resolves the promise on response", async () => {
    window.TagoIO.autoFill = false;
    const mockDataToSend = {
      id: "asd",
      variable: "some_variable",
      value: "new value",
      time: "timestamp",
      origin: "o1",
    };

    const result = sendData(mockDataToSend);

    const sentCall = mockPostMessage.mock.calls[0][0];
    const key = sentCall.key;
    expect(sentCall.variables).toStrictEqual([mockDataToSend]);

    simulateMessage({ status: true, key, result: [] });

    await expect(result).resolves.toMatchObject({ status: true, key });
  });

  it("sends data with auto-fill disabled and invokes callback on response", () => {
    window.TagoIO.autoFill = false;
    const mockSendDataCallback = vi.fn();
    const mockDataToSend = {
      id: "asd",
      variable: "some_variable",
      value: "new value",
      time: "timestamp",
      origin: "o1",
    };

    const result = sendData(mockDataToSend, mockSendDataCallback);

    const sentCall = mockPostMessage.mock.calls[0][0];
    const key = sentCall.key;

    simulateMessage({ status: true, key, result: [] });

    expect(result).toBeUndefined();
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        expect(mockSendDataCallback).toHaveBeenCalled();
        resolve();
      }, 10);
    });
  });

  it("sends data with auto-fill enabled, filling bucket and origin from widget variables", async () => {
    simulateMessage({ widget: mockWidget });

    const mockDataToSend = { id: "asd", variable: "some_variable", value: "new value", time: "timestamp" };
    const result = sendData(mockDataToSend);

    const sentCall = mockPostMessage.mock.calls.find(
      (call: unknown[]) => (call[0] as Record<string, unknown>).variables !== undefined
    );
    expect(sentCall).toBeDefined();
    const sentMessage = (sentCall as unknown[])[0] as Record<string, unknown>;
    expect(sentMessage.variables).toStrictEqual([
      { ...mockDataToSend, device: "widgetDeviceId", origin: "widgetDeviceId", bucket: "widgetBucketId" },
    ]);

    simulateMessage({ status: true, key: sentMessage.key, result: [] });

    await expect(result).resolves.toMatchObject({ status: true });
  });
});

describe("editResourceData", () => {
  const mockPostMessage = vi.fn();

  beforeAll(() => {
    window.parent.postMessage = mockPostMessage;
  });

  beforeEach(() => {
    window.TagoIO.autoFill = true;
    mockPostMessage.mockClear();
  });

  it("sends the resource edit verbatim and bypasses autoFill", async () => {
    const result = editResourceData({ device: "dev-1", name: "New name" });

    const sentCall = mockPostMessage.mock.calls[0][0];
    expect(sentCall.method).toBe("edit-resource");
    expect(sentCall.variables).toStrictEqual([{ device: "dev-1", name: "New name" }]);

    simulateMessage({ status: true, key: sentCall.key, result: [] });

    await expect(result).resolves.toMatchObject({ status: true });
  });

  it("returns undefined and invokes the callback when one is provided", () => {
    const mockCallback = vi.fn();

    const result = editResourceData({ user: "usr-1", phone: "+1 555 0100" }, mockCallback);

    const sentCall = mockPostMessage.mock.calls[0][0];
    simulateMessage({ status: true, key: sentCall.key, result: [] });

    expect(result).toBeUndefined();
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        expect(mockCallback).toHaveBeenCalled();
        resolve();
      }, 10);
    });
  });
});

describe("callEndpoint", () => {
  const mockPostMessage = vi.fn();
  const mockOnError = vi.fn();
  const endpointID = "65f1c0a2b3d4e5f6a7b8c9d0";

  beforeAll(() => {
    window.parent.postMessage = mockPostMessage;
    onError(mockOnError);
    simulateMessage({ widget: mockWidget, capabilities: ["call-endpoint"] });
  });

  beforeEach(() => {
    mockPostMessage.mockClear();
    mockOnError.mockClear();
  });

  it("resolves through window.TagoIO with the Endpoint's answer", async () => {
    type SetpointAnswer = { errors?: { setpoint?: string } };
    const promise = window.TagoIO.callEndpoint<SetpointAnswer>(endpointID, {
      method: "POST",
      path: "/setpoint",
      body: { setpoint: 50 },
    });
    // Checked by check:types: the body type passes through, as in the core and React APIs.
    expectTypeOf(promise).resolves.toEqualTypeOf<TEndpointCallResult<SetpointAnswer>>();

    expect(mockPostMessage).toHaveBeenCalledWith(
      {
        method: "call-endpoint",
        key: "staticKey",
        payload: { endpoint_id: endpointID, method: "POST", path: "/setpoint", body: { setpoint: 50 } },
      },
      "*"
    );

    const answer = {
      status: 422,
      headers: { "content-type": "application/json" },
      body: { errors: { setpoint: "Enter a number from 5 to 30." } },
    };
    simulateMessage({ status: true, key: "staticKey", method: "call-endpoint", result: answer });

    await expect(promise).resolves.toEqual(answer);
  });

  it("rejects with the dashboard's code and leaves onError alone", async () => {
    const promise = window.TagoIO.callEndpoint(endpointID);

    simulateMessage({
      status: false,
      key: "staticKey",
      method: "call-endpoint",
      code: "api_error",
      message: "The Endpoint call failed",
    });

    await expect(promise).rejects.toEqual({ code: "api_error", message: "The Endpoint call failed" });
    expect(mockOnError).not.toHaveBeenCalled();
  });

  it("keeps a failure reply without method away from onError by its key", async () => {
    const promise = window.TagoIO.callEndpoint(endpointID);

    simulateMessage({ status: false, key: "staticKey", code: "api_error", message: "The Endpoint call failed" });

    await expect(promise).rejects.toEqual({ code: "api_error", message: "The Endpoint call failed" });
    expect(mockOnError).not.toHaveBeenCalled();
  });
});

describe("closeModal", () => {
  const mockPostMessage = vi.fn();

  beforeAll(() => {
    window.parent.postMessage = mockPostMessage;
  });

  beforeEach(() => {
    mockPostMessage.mockClear();
  });

  it("sends the close modal message", () => {
    closeModal();
    expect(mockPostMessage).toHaveBeenCalledWith({ method: "close-modal" }, "*");
  });
});

describe("runAnalysis", () => {
  const mockPostMessage = vi.fn();

  beforeAll(() => {
    window.parent.postMessage = mockPostMessage;
  });

  beforeEach(() => {
    mockPostMessage.mockClear();
  });

  it("sends run-analysis message without scope", () => {
    runAnalysis();
    expect(mockPostMessage).toHaveBeenCalledWith({ method: "run-analysis", scope: undefined }, "*");
  });

  it("sends run-analysis message with scope", () => {
    const scope = [
      {
        variable: "command",
        value: "restart",
        metadata: {
          ports: [1, 2, 3],
          devices: ["device-abc", "device-def"],
        },
      },
    ];

    runAnalysis(scope);
    expect(mockPostMessage).toHaveBeenCalledWith({ method: "run-analysis", scope }, "*");
  });
});

describe("onRealtime fires for an edit that only touches metadata", () => {
  const dock = (metadata: Record<string, unknown>): TRealtimeData[] => [
    {
      data: { variable: ["dock_state"], origin: "dev1" },
      result: [{ id: "r1", variable: "dock_state", value: "dock-42", time: "2024-01-01T00:00:00Z", metadata }],
    } as unknown as TRealtimeData,
  ];

  it("fires again when only metadata changed", () => {
    // The callback is gated on the realtimeData array identity, so a merge that judged the
    // edit identical did not just skip a render: it never called the widget author's code.
    const callback = vi.fn();
    onRealtime(callback);

    simulateMessage({ realtime: dock({ label: "free" }) });
    const afterFirst = callback.mock.calls.length;

    simulateMessage({ realtime: dock({ label: "occupied" }) });

    expect(callback.mock.calls.length).toBe(afterFirst + 1);
    const delivered = callback.mock.calls[callback.mock.calls.length - 1][0] as TRealtimeData[];
    expect((delivered[0].result as Array<{ metadata?: { label?: string } }>)[0].metadata?.label).toBe("occupied");
  });

  it("stays quiet when an identical tick arrives", () => {
    const callback = vi.fn();
    onRealtime(callback);

    simulateMessage({ realtime: dock({ label: "free" }) });
    const afterFirst = callback.mock.calls.length;

    simulateMessage({ realtime: dock({ label: "free" }) });

    expect(callback.mock.calls.length).toBe(afterFirst);
  });
});

describe("onSyncAppearance", () => {
  const userInformation = (appearance?: Record<string, string>) => ({
    token: "tok",
    language: "en",
    runURL: null,
    ...(appearance ? { appearance } : {}),
  });
  const light = { mode: "light", variant: "default", palette: "default" };

  it("fires when the first appearance arrives", () => {
    const callback = vi.fn();
    onSyncAppearance(callback);

    simulateMessage({ userInformation: userInformation(light) });

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(light);
  });

  it("fires on each change of mode, variant or palette", () => {
    const callback = vi.fn();
    onSyncAppearance(callback);

    simulateMessage({ userInformation: userInformation({ ...light, mode: "dark" }) });
    simulateMessage({ userInformation: userInformation({ mode: "dark", variant: "night", palette: "default" }) });
    simulateMessage({ userInformation: userInformation({ mode: "dark", variant: "night", palette: "classic" }) });

    expect(callback).toHaveBeenCalledTimes(3);
    expect(callback).toHaveBeenLastCalledWith({ mode: "dark", variant: "night", palette: "classic" });
  });

  it("stays quiet when userInformation is re-sent with the same appearance", () => {
    simulateMessage({ userInformation: userInformation(light) });
    const callback = vi.fn();
    onSyncAppearance(callback);

    simulateMessage({ userInformation: userInformation({ ...light }) });
    simulateMessage({ userInformation: { ...userInformation({ ...light }), language: "pt" } });

    expect(callback).not.toHaveBeenCalled();
  });

  it("leaves the root color-scheme alone before the widget opts in", () => {
    simulateMessage({ userInformation: userInformation({ ...light, mode: "dark" }) });
    expect(document.documentElement.style.colorScheme).toBe("");
  });

  it("does not fire for a host that sends no appearance", () => {
    const callback = vi.fn();
    onSyncAppearance(callback);

    simulateMessage({ userInformation: userInformation() });

    expect(callback).not.toHaveBeenCalled();
  });

  it("fires for a later appearance message, and onSyncUserInformation does not", () => {
    simulateMessage({ userInformation: userInformation(light) });
    const callback = vi.fn();
    const setup = vi.fn();
    onSyncAppearance(callback);
    onSyncUserInformation(setup);

    simulateMessage({ appearance: { ...light, mode: "dark" } });

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith({ ...light, mode: "dark" });
    expect(setup).not.toHaveBeenCalled();
    onSyncUserInformation(() => {});
  });

  it("is exposed on window.TagoIO", () => {
    expect(window.TagoIO.onSyncAppearance).toBe(onSyncAppearance);
  });
});

describe("a callback that throws", () => {
  afterEach(() => {
    onSyncUserInformation(() => {});
    onRealtime(mockOnRealtimeCallback);
    vi.restoreAllMocks();
  });

  it("is logged, and the callbacks after it still run, once per change", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const setup = vi.fn(() => {
      throw new Error("setup ran twice");
    });
    const realtime = vi.fn();
    const appearance = vi.fn();
    onSyncUserInformation(setup);
    onRealtime(realtime);
    onSyncAppearance(appearance);

    simulateMessage({
      userInformation: {
        token: "t",
        language: "en",
        runURL: null,
        appearance: { mode: "dark", variant: "a", palette: "default" },
      },
    });
    simulateMessage({
      realtime: [
        {
          data: { variable: ["v"], origin: "d", bucket: "b" },
          result: [{ id: "after-throw", variable: "v", device: "d", bucket: "b", time: "t", value: 1 }],
        },
      ],
    });

    expect(setup).toHaveBeenCalledTimes(1);
    expect(appearance).toHaveBeenCalledTimes(1);
    expect(realtime).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith("[TagoIO Widget] A callback threw an error:", expect.any(Error));
  });
});

describe("ready", () => {
  const originalPostMessage = window.parent.postMessage;

  afterEach(() => {
    window.parent.postMessage = originalPostMessage;
  });

  it("posts a bare loaded message when called with no argument", () => {
    const postMessage = vi.fn();
    window.parent.postMessage = postMessage;

    window.TagoIO.ready();

    expect(postMessage).toHaveBeenCalledWith({ loaded: true }, "*");
  });

  it("posts a bare loaded message for null, as it always has", () => {
    const postMessage = vi.fn();
    window.parent.postMessage = postMessage;

    window.TagoIO.ready(null);

    expect(postMessage).toHaveBeenCalledWith({ loaded: true }, "*");
  });

  it("sends the requested features in the loaded message", () => {
    const postMessage = vi.fn();
    window.parent.postMessage = postMessage;

    window.TagoIO.ready({ features: ["color-scheme"] });

    // An opted-in handshake also says which scheme the root shows: none yet.
    expect(postMessage).toHaveBeenCalledWith(
      { loaded: true, features: ["color-scheme"], colorScheme: null, pageID: expect.any(String) },
      "*"
    );
  });
});

describe("ready with the color-scheme feature", () => {
  const originalPostMessage = window.parent.postMessage;

  afterEach(() => {
    window.parent.postMessage = originalPostMessage;
  });

  it("keeps the root color-scheme on the app's mode", () => {
    window.parent.postMessage = vi.fn();
    const info = (mode: string) => ({
      token: "t",
      language: "en",
      runURL: null,
      appearance: { mode, variant: "default", palette: "default" },
    });

    window.TagoIO.ready({ features: ["color-scheme"] });
    simulateMessage({ userInformation: info("dark") });
    expect(document.documentElement.style.colorScheme).toBe("dark");

    simulateMessage({ userInformation: info("light") });
    expect(document.documentElement.style.colorScheme).toBe("light");

    // An older host sends no appearance, so the last value stays.
    simulateMessage({ userInformation: { token: "t", language: "en", runURL: null } });
    expect(document.documentElement.style.colorScheme).toBe("light");
  });
});
