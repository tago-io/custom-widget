import type { TDashboardViewer } from "@tago-io/custom-dashboard";
import { useSyncExternalStore } from "react";

import { useDashboardClient } from "./use-dashboard-client.js";

/**
 * Who is looking at the dashboard: the account in Admin, the Run user in TagoRUN, or `anonymous`, a guard for the
 * TagoRUN Anonymous User. Use it to pick a screen, never as a permission: the server still checks every query and Endpoint call.
 *
 * `null` until the host names the viewer, about one round trip after the handshake, and for good on a host that
 * does not send it. Hide controls while it is `null`. Re-renders only when the viewer actually changes.
 */
export function useDashboardViewer(): TDashboardViewer | null {
  const client = useDashboardClient();
  return useSyncExternalStore(client.viewer.subscribe, client.viewer.get, client.viewer.get);
}
