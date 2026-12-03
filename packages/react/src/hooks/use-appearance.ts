import type { TAppearance, WidgetState } from "@tago-io/custom-widget-core";

import { useStoreSelector } from "./use-store-selector.js";

// The store keeps the same appearance object until its values change, so a repeat does not re-render.
const selector = (state: WidgetState): TAppearance | null => state.appearance;

/** The host app's current mode, variant and palette, or `null` until the host sends one (older hosts never do). */
export function useAppearance(): TAppearance | null {
  return useStoreSelector(selector);
}
