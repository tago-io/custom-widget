---
"@tago-io/custom-widget-core": minor
"@tago-io/custom-widget": minor
"@tago-io/custom-widget-react": minor
"@tago-io/custom-dashboard": minor
"@tago-io/custom-dashboard-react": minor
---

Widgets and Custom Dashboards can read the mode, variant and palette the app shows. In a Custom Widget, use `TagoIO.onSyncAppearance(callback)`, `useAppearance()` or `useUserInformation().appearance`: the value is `{ mode, variant, palette }`, where `mode` is always `"light"` or `"dark"` (with System, what the OS resolves to), and it arrives at start and on every change with no reload. On a host that predates this, it never arrives and `useAppearance()` stays `null`. A palette this SDK version does not know reads as `"default"`. In a Custom Dashboard, use `TagoDashboard.appearance` (`get` and `subscribe`) or `useDashboardAppearance()`, which fall back to `"default"` for variant and palette.

`variant` means different things in TagoRUN and Admin: in Admin it is one of Admin's four variants, in a TagoRUN app it is `default` or the ID of a variant the builder named. `palette` is the shared vocabulary, the base palette the variant is built on.

A widget can have its iframe follow the app's mode: call `ready({ features: ["color-scheme"] })` (the `readyOptions` prop in React). The SDK then sets `color-scheme` on the page root at the first appearance and on every change, and tells the host, which gives the iframe the same scheme. `light-dark()`, system colors and form controls follow the app and the background stays transparent. `prefers-color-scheme` follows the app only in Safari and the TagoRUN iOS app; in Chrome and the TagoRUN Android app (Android System WebView) it follows the operating system. Without the opt-in, the iframe keeps `color-scheme: normal`.

The host sends `userInformation` again on every appearance change, so `onSyncUserInformation` fires again on each theme switch and `useUserInformation()` returns a new object. Keep one-time setup out of that callback.

New types: `TAppearance`, `TAppearancePalette` (core), `TDashboardAppearance`, `TDashboardPalette` (dashboard). `TUserInformation` gains an optional `appearance`, and `TReadyOptions` an optional `features`.
