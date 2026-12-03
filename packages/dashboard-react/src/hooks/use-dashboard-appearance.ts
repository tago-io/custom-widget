import type { TDashboardAppearance } from "@tago-io/custom-dashboard";
import { useSyncExternalStore } from "react";

import { useDashboardClient } from "./use-dashboard-client.js";

/**
 * The host's mode, variant and palette. Variants are different in TagoRUN and Admin: `variant` is
 * the picked one's identity and `palette` is the base it is built on. Both stay `"default"` until
 * the host sends them. Like the theme, it re-renders only on a real change.
 */
export function useDashboardAppearance(): TDashboardAppearance {
  const client = useDashboardClient();
  return useSyncExternalStore(client.appearance.subscribe, client.appearance.get, client.appearance.get);
}
