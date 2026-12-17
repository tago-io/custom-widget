---
"@tago-io/custom-dashboard": minor
---

Open another dashboard from a Custom Dashboard with `dashboard.open(dashboardID, params)`, on the client and on `window.TagoDashboard`. The shell's sandbox blocks links that target the top window, so the host opens the dashboard in place after checking the viewer can read it, and a Custom Dashboard target receives `params` as its link parameters. A dashboard the viewer cannot read rejects with `not_found` or `forbidden`, and a bad ID, a non-string value or a reserved key rejects with `bad_request` before anything navigates. A host that predates the op answers `unknown_op`. `examples/dev-host.html` answers it too.
