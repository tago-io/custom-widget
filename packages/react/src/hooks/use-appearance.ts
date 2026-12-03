import type { TAppearance, WidgetState } from "@tago-io/custom-widget-core";

import { useStoreSelector } from "./use-store-selector.js";

const selector = (state: WidgetState): TAppearance | null => state.userInformation?.appearance ?? null;

// The host re-sends userInformation on a change, so compare by value to keep a repeat from re-rendering.
function appearanceEqual(a: TAppearance | null, b: TAppearance | null): boolean {
  if (a === null || b === null) return a === b;
  return a.mode === b.mode && a.variant === b.variant && a.palette === b.palette;
}

/** The host app's current mode, variant and palette, or `null` until the host sends one (older hosts never do). */
export function useAppearance(): TAppearance | null {
  return useStoreSelector(selector, appearanceEqual);
}
