import { generateId } from "../bridge/generate-id.js";
import { BRIDGE_DESTROYED, MessageBridge } from "../bridge/message-bridge.js";
import type {
  InboundMessage,
  OutboundMessage,
  RealtimeStrategy,
  StoreOptions,
  TData,
  TDataRecordInput,
  TEndpointCallError,
  TEndpointCallErrorCode,
  TEndpointCallOptions,
  TEndpointCallResult,
  TEndpointQueryValue,
  TError,
  TAppearance,
  TAppearancePalette,
  TReadyOptions,
  TRealtimeData,
  TResourceEditInput,
  TUserInformation,
  WidgetState,
} from "../types/index.js";
import { appendStrategy, mergeStrategy, replaceStrategy } from "./realtime-strategies.js";

const INITIAL_STATE: WidgetState = {
  widget: null,
  realtimeData: [],
  userInformation: null,
  appearance: null,
  blueprintDevices: null,
  errors: [],
  isReady: false,
  capabilities: null,
  realtimeEventCount: 0,
  lastRealtimeAt: null,
};

const SERVER_SNAPSHOT: WidgetState = { ...INITIAL_STATE };

/** The dashboard runs the same check; running it here fails a malformed ID before anything is posted. */
const ENDPOINT_ID_PATTERN = /^[a-z0-9]{24}$/i;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function endpointCallError(code: TEndpointCallErrorCode, message: string): TEndpointCallError {
  return { code, message };
}

function errorMessage(error: unknown): string {
  return isObject(error) && typeof error.message === "string" ? error.message : String(error);
}

/**
 * The bridge rejects with the dashboard's failure reply, with BRIDGE_DESTROYED once the store is destroyed, or with
 * what postMessage threw before posting, such as a DataCloneError. callEndpoint checks for a destroyed bridge before
 * posting, so BRIDGE_DESTROYED here means the call was sent.
 */
function toEndpointCallError(reason: unknown): TEndpointCallError {
  if (isObject(reason) && reason.status === false) {
    const code = typeof reason.code === "string" && reason.code ? reason.code : "api_error";
    const message =
      typeof reason.message === "string" && reason.message
        ? reason.message
        : "The dashboard could not call the Endpoint.";
    return endpointCallError(code, message);
  }
  if (reason instanceof Error && reason.message === BRIDGE_DESTROYED) {
    return endpointCallError("aborted", "The widget stopped before the dashboard answered. The Endpoint may have run.");
  }
  return endpointCallError("bad_request", `The request could not be posted to the dashboard: ${errorMessage(reason)}`);
}

function constructorName(value: object): string {
  return (value as { constructor?: { name?: string } }).constructor?.name || "object";
}

/** Names a value in an error message without converting it, which throws for a prototype-free object or a Symbol. */
function describeValue(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (value === null || value === undefined) return String(value);
  return `a value of type ${typeof value === "object" ? constructorName(value) : typeof value}`;
}

/** An object literal, prototype-free ones included. Not an array, a Map, a Date or a class instance. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!isObject(value)) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

// A browser without BigInt (Safari before 14) still loads the SDK; it only skips that check.
const boxedTypes = typeof BigInt === "function" ? [Number, String, Boolean, BigInt] : [Number, String, Boolean];
const boxedValueOf = boxedTypes.map((type) => type.prototype.valueOf as (this: object) => unknown);

/**
 * JSON writes a Number, String or Boolean object as its value, and refuses a BigInt object as it refuses a bigint, but
 * a replacer still sees the object. JSON goes by the value the object holds, which is what valueOf reads and throws
 * without, so an object from another frame counts, and one that only inherits from Number.prototype, or a Proxy around
 * a boxed value, does not: JSON writes those as {}.
 */
function isBoxedPrimitive(value: object): boolean {
  return boxedValueOf.some((valueOf) => {
    try {
      valueOf.call(value);
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * JSON writes a FormData, a Map, a Blob, or a class instance that keeps its data in private fields, as {}, so the
 * Analysis would get an empty body and no error. That is any object other than a plain object, an array or a boxed
 * primitive with no enumerable fields of its own. A replacer sees each value after toJSON() ran, so a Date inside an
 * object arrives here as its string, and a class instance with fields is written as its fields.
 */
function refuseValuesJsonEmpties(_key: string, value: unknown): unknown {
  const emptied =
    isObject(value) &&
    !Array.isArray(value) &&
    !isPlainObject(value) &&
    !isBoxedPrimitive(value) &&
    Object.keys(value).length === 0;
  if (emptied) {
    throw new TypeError(
      `The body holds a value of type ${constructorName(value)}, which JSON writes as {}. Convert it to a plain object.`
    );
  }
  return value;
}

/**
 * The dashboard sends a body that is not a string as JSON, so it takes JSON's rules here: toJSON() applies, as for a
 * Date inside an object, and a value JSON cannot encode, such as a BigInt or a cycle, is refused before anything is
 * posted. So are two values that JSON would send wrong: one it writes as {} (see refuseValuesJsonEmpties), and one whose
 * JSON is a bare string, such as a top-level Date. Decoded, that is a string again, which the dashboard sends as text,
 * so the Analysis would get `scope` nil.
 */
function encodeEndpointBody(body: unknown): unknown {
  if (body === undefined || typeof body === "string") return body;
  const json = JSON.stringify(body, refuseValuesJsonEmpties);
  if (json === undefined) throw new TypeError(`The body, ${describeValue(body)}, is not a JSON value.`);
  const encoded = JSON.parse(json) as unknown;
  if (typeof encoded === "string") {
    throw new TypeError(
      "The body's JSON is a bare string, which the dashboard would send as text. Put the value in an object, or pass a string to send text."
    );
  }
  return encoded;
}

/** `Number.isFinite` never coerces, so it also refuses NaN, Infinity and anything that is not a number. */
function isQueryValue(value: unknown): value is TEndpointQueryValue {
  return typeof value === "string" || typeof value === "boolean" || Number.isFinite(value);
}

/**
 * The dashboard accepts only strings, finite numbers and booleans, or arrays of them, and refuses the whole call over
 * one bad value with a message that names no key. Checking here names the key and costs no round trip. A key set to
 * undefined is left out, as JSON leaves one out of a body.
 */
function encodeEndpointQuery(query: unknown): Record<string, TEndpointQueryValue | TEndpointQueryValue[]> {
  // A URLSearchParams or a Map has no entries of its own, so it would go out as an empty query.
  if (!isPlainObject(query)) {
    throw new TypeError(
      `The query must be a plain object of keys and values, not ${describeValue(query)}. For a URLSearchParams, pass Object.fromEntries(params).`
    );
  }
  // No prototype, so a __proto__ key stays a key instead of setting the prototype.
  const encoded = Object.create(null) as Record<string, TEndpointQueryValue | TEndpointQueryValue[]>;
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    // One copy, read by index as JSON reads an array, is both checked and sent. every() skips holes, which the copy
    // turns into undefined, so the copy is what gets checked.
    const items = Array.isArray(value) ? Array.from({ length: value.length }, (_, index) => value[index]) : null;
    if (isQueryValue(value)) {
      encoded[key] = value;
    } else if (items?.every(isQueryValue)) {
      encoded[key] = items;
    } else {
      throw new TypeError(
        `Query key ${JSON.stringify(key)} must be a string, a finite number or a boolean, or an array of them.`
      );
    }
  }
  return encoded;
}

/** The reply comes from another window, so its shape is checked before the caller gets it. */
function readEndpointResult<TBody>(reply: unknown): TEndpointCallResult<TBody> {
  const result = isObject(reply) ? reply.result : undefined;
  if (isObject(result) && typeof result.status === "number" && isObject(result.headers)) {
    return result as TEndpointCallResult<TBody>;
  }
  throw endpointCallError("api_error", "The dashboard sent a malformed reply.");
}

const APPEARANCE_PALETTES: readonly TAppearancePalette[] = ["default", "high-contrast", "eye-comfort", "classic"];

/**
 * The host's appearance as the types promise it, or undefined without a light or dark mode. A palette from a newer
 * host reads as "default", and so does a missing variant, as in the dashboard SDK.
 */
function readAppearance(value: unknown): TAppearance | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { mode, variant, palette } = value as Record<string, unknown>;
  if (mode !== "light" && mode !== "dark") return undefined;
  return {
    mode,
    variant: typeof variant === "string" ? variant : "default",
    palette: APPEARANCE_PALETTES.find((known) => known === palette) ?? "default",
  };
}

function isSameAppearance(a: TAppearance, b: TAppearance | null): boolean {
  return a.mode === b?.mode && a.variant === b.variant && a.palette === b.palette;
}

/**
 * Names this page to the host with an opted-in `loaded` and with the report that takes the scheme back. That report is
 * sent as the page leaves, and browsers deliver it with no `source`, so this is how the host knows its iframe. It is made
 * on first use: some server runtimes refuse random values while a module loads.
 */
let pageID: string | undefined;

function getPageID(): string {
  if (pageID === undefined) pageID = generateId();
  return pageID;
}

/**
 * The color-scheme the SDK wrote on the page's root, which the host mirrors on the iframe. The root belongs to the page,
 * not to a store, so a store that replaces another, as a remounted provider does, finds what the last one left there.
 */
let writtenColorScheme: TAppearance["mode"] | null = null;

/** The scheme the SDK wrote on the root while the root still has it, or null. */
function rootColorScheme(): TAppearance["mode"] | null {
  if (writtenColorScheme === null || typeof document === "undefined") return null;
  return document.documentElement.style.colorScheme === writtenColorScheme ? writtenColorScheme : null;
}

function postToHost(message: OutboundMessage): void {
  window.parent.postMessage(message, "*");
}

/**
 * The page is leaving while the host mirrors its root's scheme. The host drops it, so the next page in this iframe,
 * with or without the SDK, starts from `normal` instead of a scheme its root does not have. The root keeps the scheme
 * after a store is destroyed, so this does not depend on any store.
 */
function retractColorScheme(): void {
  if (rootColorScheme() !== null) {
    postToHost({ method: "report-color-scheme", colorScheme: null, pageID: getPageID() });
  }
}

/**
 * A page the browser restores from its back-forward cache took its scheme back as it left, and its root still has it,
 * so it reports the scheme again.
 */
function reportColorSchemeOnRestore(event: PageTransitionEvent): void {
  const scheme = rootColorScheme();
  if (event.persisted && scheme !== null) {
    postToHost({ method: "report-color-scheme", colorScheme: scheme });
  }
}

export class WidgetStore {
  private state: WidgetState = { ...INITIAL_STATE };
  private listeners = new Set<() => void>();
  private bridge: MessageBridge;
  private initialized = false;
  private strategy: RealtimeStrategy;
  private maxRecords: number;
  private readyOptions: TReadyOptions;
  private bridgeOptions: { allowedOrigins?: string[] };
  private colorSchemeOptIn = false;
  private unsubBridge: (() => void) | null = null;
  /** Keys of the callEndpoint requests in flight, so a failure reply to one is known even without `method`. */
  private endpointCallKeys = new Set<string>();

  constructor(options: StoreOptions = {}) {
    this.strategy = options.realtimeStrategy ?? "merge";
    this.maxRecords = options.realtimeMaxRecords ?? 1000;
    this.readyOptions = options.readyOptions ?? {};
    this.bridgeOptions = { allowedOrigins: options.allowedOrigins };

    this.bridge = new MessageBridge(this.bridgeOptions);

    if (typeof window !== "undefined") {
      this.unsubBridge = this.bridge.onMessage(this.handleInbound);
    }
  }

  private handleInbound = (data: InboundMessage): void => {
    const partial: Partial<WidgetState> = {};

    if (data.userInformation) {
      // The handshake carries the first appearance inside userInformation. Later ones arrive on their own, so the
      // store keeps the appearance apart and userInformation stays the object the handshake sent.
      const { appearance, ...userInformation } = data.userInformation as TUserInformation & { appearance?: unknown };
      partial.userInformation = userInformation;
      this.receiveAppearance(appearance, partial);
    }

    if (data.appearance !== undefined) {
      this.receiveAppearance(data.appearance, partial);
    }

    if (data.blueprintDevices) {
      partial.blueprintDevices = data.blueprintDevices;
    }

    if (data.widget) {
      partial.widget = data.widget;
      partial.isReady = true;
      // The list comes with the widget settings. A later message without it keeps the list already known, and a
      // dashboard that predates the list never sends one, so its first message settles it as empty, not unknown.
      if (Array.isArray(data.capabilities)) {
        partial.capabilities = data.capabilities;
      } else if (this.state.capabilities === null) {
        partial.capabilities = [];
      }
    }

    // A call-endpoint failure already rejects that call's promise, so it stays out of `errors`. The key identifies it
    // while the call is in flight; the method the dashboard echoes identifies it after that.
    const isEndpointCallReply =
      (data.key !== undefined && this.endpointCallKeys.has(data.key)) || data.method === "call-endpoint";
    if (data.status === false && !isEndpointCallReply) {
      const error = data as unknown as TError;
      partial.errors = [...this.state.errors, error];
    }

    if (Object.keys(partial).length > 0) {
      this.state = { ...this.state, ...partial };
    }

    if (data.realtime) {
      this.updateRealtime(data.realtime);
    } else if (Object.keys(partial).length > 0) {
      this.emit();
    }
  };

  private updateRealtime(incoming: TRealtimeData[]): void {
    let newData: TRealtimeData[];

    switch (this.strategy) {
      case "replace":
        newData = replaceStrategy(this.state.realtimeData, incoming);
        break;
      case "append":
        newData = appendStrategy(this.state.realtimeData, incoming, this.maxRecords);
        break;
      default:
        newData = mergeStrategy(this.state.realtimeData, incoming);
        break;
    }

    this.state = {
      ...this.state,
      realtimeData: newData,
      realtimeEventCount: this.state.realtimeEventCount + 1,
      lastRealtimeAt: Date.now(),
    };
    this.emit();
  }

  private updateState(partial: Partial<WidgetState>): void {
    this.state = { ...this.state, ...partial };
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe = (callback: () => void): (() => void) => {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  };

  getSnapshot = (): WidgetState => {
    return this.state;
  };

  getServerSnapshot = (): WidgetState => {
    return SERVER_SNAPSHOT;
  };

  initialize(): void {
    if (this.initialized) return;
    this.initialized = true;

    // Recreate bridge if it was destroyed (e.g. React StrictMode remount)
    if (this.bridge.isDestroyed) {
      this.bridge = new MessageBridge(this.bridgeOptions);
      if (typeof window !== "undefined") {
        this.unsubBridge = this.bridge.onMessage(this.handleInbound);
      }
    }

    this.ready(this.readyOptions);
  }

  /**
   * Tells the host the widget is loaded. Opting into `"color-scheme"` also keeps the page root's color-scheme on the
   * app's mode. While opted in, the SDK owns the root's inline color-scheme; a later `ready()` without the opt-in
   * clears it.
   */
  ready(options: TReadyOptions = {}): void {
    // A destroyed store posts nothing, so it must not take the root either: the host would never hear of the scheme.
    // initialize() brings the store back.
    if (this.bridge.isDestroyed) return;
    // The host accepts the feature only from an array of strings, so anything else must not opt in here either.
    const features: unknown = options.features;
    this.colorSchemeOptIn =
      Array.isArray(features) && features.every((f) => typeof f === "string") && features.includes("color-scheme");
    // An opted-in `loaded` tells the host what the root shows now, so a repeated ready() keeps the iframe's scheme and
    // a new page in the same iframe starts from none.
    this.bridge.send({
      loaded: true,
      ...options,
      ...(this.colorSchemeOptIn && { colorScheme: rootColorScheme(), pageID: getPageID() }),
    });
    if (this.colorSchemeOptIn) {
      this.applyColorScheme(this.state.appearance);
    } else if (rootColorScheme() !== null) {
      document.documentElement.style.colorScheme = "";
      writtenColorScheme = null;
    }
  }

  /**
   * Keeps an appearance the host sent, as the same object while its values stay the same, and puts its mode on the root
   * when the widget opted in. One without a light or dark mode, such as none from an older host, changes nothing.
   */
  private receiveAppearance(value: unknown, partial: Partial<WidgetState>): void {
    const appearance = readAppearance(value);
    if (!appearance) return;
    if (!isSameAppearance(appearance, this.state.appearance)) {
      partial.appearance = appearance;
    }
    this.applyColorScheme(appearance);
  }

  /**
   * Keeps the page root on the app's mode and tells the host, which then gives the iframe the same color-scheme. A root
   * and an iframe on different schemes get an opaque canvas painted behind the page; the root changes first, so the
   * canvas the browser may paint in between already has the new mode's color. Only the root's inline color-scheme is
   * written.
   */
  private applyColorScheme(appearance: TAppearance | null): void {
    if (!this.colorSchemeOptIn || !appearance || typeof document === "undefined") return;
    document.documentElement.style.colorScheme = appearance.mode;
    writtenColorScheme = appearance.mode;
    // The same listeners are added once, however often this runs, and stay: each one checks the root first.
    window.addEventListener("pagehide", retractColorScheme);
    window.addEventListener("pageshow", reportColorSchemeOnRestore);
    this.bridge.send({ method: "report-color-scheme", colorScheme: appearance.mode });
  }

  destroy(): void {
    this.unsubBridge?.();
    this.bridge.destroy();
    this.listeners.clear();
    this.initialized = false;
    // The root keeps the last scheme, which still matches the iframe, and the page still takes it back as it leaves.
    // The next ready() decides the opt-in again.
    this.colorSchemeOptIn = false;
  }

  sendData(records: TDataRecordInput | TDataRecordInput[]): Promise<TData> {
    const vars = Array.isArray(records) ? records : [records];
    return this.bridge.sendWithResponse({ variables: vars });
  }

  editData(records: TDataRecordInput | TDataRecordInput[]): Promise<TData> {
    const vars = Array.isArray(records) ? records : [records];
    return this.bridge.sendWithResponse({ variables: vars, method: "edit" });
  }

  deleteData(records: string | string[]): Promise<TData> {
    const vars = Array.isArray(records) ? records : [records];
    return this.bridge.sendWithResponse({ variables: vars, method: "delete" });
  }

  editResourceData(records: TResourceEditInput | TResourceEditInput[]): Promise<TData> {
    const vars = Array.isArray(records) ? records : [records];
    return this.bridge.sendWithResponse({ variables: vars, method: "edit-resource" });
  }

  /**
   * Call an Analysis Endpoint through the dashboard, which sends the viewer's session. Every HTTP answer
   * resolves, 4xx and 5xx included, except a redirect, which the dashboard refuses; the promise rejects with a
   * TEndpointCallError only when the call did not complete.
   */
  async callEndpoint<TBody = unknown>(
    endpointID: string,
    options?: TEndpointCallOptions
  ): Promise<TEndpointCallResult<TBody>> {
    if (typeof endpointID !== "string" || !ENDPOINT_ID_PATTERN.test(endpointID)) {
      throw endpointCallError(
        "bad_request",
        `Invalid Endpoint ID ${describeValue(endpointID)}: pass the 24-character ID of the Analysis.`
      );
    }

    const { capabilities } = this.state;
    if (capabilities === null) {
      throw endpointCallError(
        "not_ready",
        "The widget settings have not arrived yet. Call callEndpoint after the widget starts."
      );
    }
    // A dashboard without the operation never answers it, so the call stops here instead of waiting.
    if (!capabilities.includes("call-endpoint")) {
      throw endpointCallError("unsupported", "This dashboard does not support Endpoint calls from custom widgets.");
    }

    let payload: Record<string, unknown>;
    try {
      // A path string passed where the options go would otherwise run GET / on the Endpoint.
      if (options !== undefined && !isPlainObject(options)) {
        throw new TypeError(
          `The options must be an object such as { method, path, query, body }, not ${describeValue(options)}.`
        );
      }
      // Named fields only, and no `variables`: the dashboard sends any message with `variables` to the data operations.
      const { method, path, query, body } = options ?? {};
      // The dashboard refuses this too, but with a message that does not say why, and a missing `method` is the usual cause.
      if (body !== undefined && (typeof method !== "string" || method.toUpperCase() === "GET")) {
        throw new TypeError('A body is not allowed with GET, the default method. Set method, for example to "POST".');
      }
      payload = {
        endpoint_id: endpointID,
        method,
        path,
        query: query === undefined ? undefined : encodeEndpointQuery(query),
        body: encodeEndpointBody(body),
      };
    } catch (error) {
      throw endpointCallError("bad_request", `The request cannot be sent: ${errorMessage(error)}`);
    }

    // Checked here so this rejection says nothing was sent, while one from the bridge means the call may have run.
    if (this.bridge.isDestroyed) {
      throw endpointCallError("aborted", "The widget stopped before the call was sent. Nothing was sent.");
    }

    // The bridge settles the request and runs handleInbound in one synchronous pass, and the await below resumes
    // only after it, so handleInbound still finds the key of the reply that settles the call.
    const key = generateId();
    this.endpointCallKeys.add(key);
    let reply: unknown;
    try {
      reply = await this.bridge.sendWithResponse({ method: "call-endpoint", payload }, key);
    } catch (reason) {
      throw toEndpointCallError(reason);
    } finally {
      // Every way the request settles passes here: an answer, a failure reply, a destroyed bridge or a failed post.
      this.endpointCallKeys.delete(key);
    }
    return readEndpointResult<TBody>(reply);
  }

  openLink(url: string): void {
    this.bridge.send({ method: "open-link", url });
  }

  closeModal(): void {
    this.bridge.send({ method: "close-modal" });
  }

  runAnalysis(scope?: unknown): void {
    this.bridge.send({ method: "run-analysis", scope });
  }

  /**
   * Ask the parent to re-fetch this widget's resource collections and push a fresh
   * `realtime` payload back. Fire-and-forget: the updated data arrives via onRealtime.
   */
  refreshResources(): void {
    this.bridge.send({ method: "refresh-resources" });
  }

  clearErrors(): void {
    this.updateState({ errors: [] });
  }

  clearRealtimeData(): void {
    this.updateState({
      realtimeData: [],
      realtimeEventCount: 0,
      lastRealtimeAt: null,
    });
  }

  getBridge(): MessageBridge {
    return this.bridge;
  }
}
