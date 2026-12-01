# @tago-io/custom-widget-react

## 2.5.0

### Minor Changes

- ba5965c: Call an Analysis Endpoint from a Custom Widget with the viewer's session, through `callEndpoint` on the core store, `window.TagoIO.callEndpoint` and the new `useCallEndpoint` hook: every HTTP answer except a redirect resolves with `{ status, headers, body }`, and the promise rejects with `{ code, message }` only when the call did not complete. The React data hooks also no longer stay busy after a StrictMode remount or when the reply arrives while an `<Activity>` hides them, and `useDictionary` loads under StrictMode.

  Changes to check when you upgrade:
  - `WidgetState.capabilities` is a new required field. Mocks and tests that build a `WidgetState` literal must add it, for example `capabilities: null`.
  - `TMethod` gains `"call-endpoint"`, so an exhaustive `switch` over `TMethod` must handle it.
  - A request made after the core store is destroyed now rejects at once instead of waiting forever. In React that means after `TagoIOProvider` unmounts, or while an `<Activity>` hides it. Code that calls `sendData`, `editData`, `deleteData` or `editResourceData` without handling the promise may see new unhandled rejections. A request whose message `postMessage` cannot copy already rejected; it now also leaves nothing pending.
  - `useSendData`, `useEditData`, `useDeleteData` and `useEditResourceData` follow only the latest call, as `useCallEndpoint` does: with two calls in flight, the first reply no longer clears the busy flag or sets `error`. Their `reset()` now also detaches the call in flight, so its reply no longer changes their state.
  - The `error` of those four hooks is typed `TError | Error | null`. A dashboard failure is still the plain `{ status: false, message }` reply, but a request that could not be posted, or that the provider stopped waiting for, rejects with an `Error`. Reading `error.message` still compiles; reading `status` or `result` needs a check first.
  - `MessageBridge.sendWithResponse`, which the core package exports, takes an optional `key` as its second argument. It rejects an empty key, since no reply could settle that request, and a key whose request is still waiting, since the new request would leave that one unsettled. Called without a key, it works as before.
  - A request a child component makes in its own `useLayoutEffect`, on a StrictMode replay or when an `<Activity>` shows the provider again, rejects without being sent: a child's layout effects run before the provider starts its store again. Make requests from `useEffect` or an event handler.

### Patch Changes

- Updated dependencies [ba5965c]
  - @tago-io/custom-widget-core@2.5.0

## 2.4.0

### Patch Changes

- @tago-io/custom-widget-core@2.4.0

## 2.3.0

### Patch Changes

- Updated dependencies [feac263]
  - @tago-io/custom-widget-core@2.3.0

## 2.2.0

### Minor Changes

- a6e9440: Add React support for editing resources with typed resource edit payloads via `editResourceData`. Removes `entity_list` from the edit surface and fixes resource editing examples to resolve tag and param columns and preserve numeric entity values on edit.

### Patch Changes

- Updated dependencies [a6e9440]
  - @tago-io/custom-widget-core@2.2.0

## 2.1.0

### Minor Changes

- af21db0: Add support for reading platform resources in realtime, with `refreshResources` for on-demand resource updates and resource exclusion in `useWidgetData`. Resource result values are now typed as JSON.

### Patch Changes

- Updated dependencies [af21db0]
  - @tago-io/custom-widget-core@2.1.0
