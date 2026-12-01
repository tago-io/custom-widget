# @tago-io/custom-dashboard-react

## 2.5.0

### Patch Changes

- @tago-io/custom-dashboard@2.5.0

## 2.4.0

### Minor Changes

- f7999c8: Custom Dashboards call Analysis Endpoints through the SDK. `endpoint.list()` returns the Endpoints the viewer may call, and `endpoint.call(analysisID, { method, path, query, body })` resolves `{ status, headers, body }` for every HTTP answer, 4xx and 5xx included, rejecting only when the call did not complete. Before posting, the SDK checks the body and the query and rejects with `bad_request`: a body on a `GET`, a body JSON cannot encode or would send as `{}` or as text, and a query value that is not a string, a finite number or a boolean, or an array of them; an array with a gap is refused too. The error names the key. A body follows JSON's rules, so a `Number`, `String` or `Boolean` object is sent as its value, whether it sits inside the body or is the whole body. Calls are never shared between identical requests or retried. `@tago-io/custom-dashboard-react` adds `useCallEndpoint()`, which returns `{ callEndpoint, isCalling, error, reset }` and follows the latest call. `timeoutMs` on `sql.list` and `sql.run` changes too: `Infinity` now turns the transport backstop off, where before it made the call fail at once; a value past what `setTimeout` honors is capped at about 24.8 days instead of failing at once; and a numeric string still works.

### Patch Changes

- Updated dependencies [f7999c8]
  - @tago-io/custom-dashboard@2.4.0

## 2.3.0

### Minor Changes

- ce404fb: First release of the Custom Dashboard SDK. `@tago-io/custom-dashboard` is a promise client for the Custom Dashboard `postMessage` bridge that runs saved TagoSQL queries and reads the host's theme, style and link params; `@tago-io/custom-dashboard-react` adds a React provider and hooks on top of it.

### Patch Changes

- Updated dependencies [ce404fb]
  - @tago-io/custom-dashboard@2.3.0
