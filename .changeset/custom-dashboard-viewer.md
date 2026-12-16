---
"@tago-io/custom-dashboard": minor
"@tago-io/custom-dashboard-react": minor
---

A Custom Dashboard can tell who is viewing it. The host posts `dashboard:viewer` after the handshake, and the SDK exposes it as `viewer.get()` and `viewer.subscribe()`, as `window.TagoDashboard.viewer` in the script build, and through the new `useDashboardViewer` hook. The value is `{ type: "account", id, name, timezone, tags: [] }` in Admin, `{ type: "run_user", id, name, timezone, tags }` in TagoRUN, `{ type: "anonymous" }` as a guard for the TagoRUN Anonymous User, which cannot open a Custom Dashboard, and `null` until the host sends one. TagoRUN does not report a Run user's tags, so `tags` is `null` there. The viewer is for display only: the server still checks every query and Endpoint call against the viewer's session.

Changes to check when you upgrade:

- `TInboundMessage` gains `{ type: "dashboard:viewer"; viewer: TDashboardViewer }`, so an exhaustive `switch` over it must handle it.
