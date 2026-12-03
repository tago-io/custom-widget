/**
 * Appearance Example
 *
 * Shows the mode, variant and palette the app is using, and keeps them current.
 * This is the React equivalent of the JavaScript "appearance.html" example.
 *
 * mode is "light" or "dark", already resolved: with System it is what the OS reports.
 * In Admin, variant is one of Admin's four (default, high-contrast, eye-comfort, classic).
 * In a TagoRUN app it is "default" or the ID of a variant the builder named, so do not match
 * it against a fixed list. palette is the base palette the variant is built on, and is the
 * safe value to branch on.
 *
 * useAppearance returns null until the host sends the value, and an older host never does.
 * Render a default look for that case.
 *
 * The color-scheme opt-in makes the iframe and the page root follow the app's mode. The SDK
 * sets color-scheme on the root, so do not declare one. light-dark() and form controls follow
 * the app; prefers-color-scheme does only in Safari and the TagoRUN iOS app, so read the mode
 * from useAppearance instead.
 */

import { TagoIOProvider, useAppearance } from "@tago-io/custom-widget-react";
import React from "react";

function App() {
  return (
    <TagoIOProvider readyOptions={{ features: ["color-scheme"] }}>
      <AppearanceCard />
    </TagoIOProvider>
  );
}

function AppearanceCard() {
  const appearance = useAppearance();

  if (!appearance) {
    return <p style={{ padding: 20 }}>Waiting for the host. Showing the default look.</p>;
  }

  const dark = appearance.mode === "dark";

  return (
    <div
      style={{
        padding: 16,
        fontFamily: "system-ui, sans-serif",
        background: dark ? "#14161a" : "#ffffff",
        color: dark ? "#f2f3f5" : "#14161a",
      }}
    >
      <p>Mode: {appearance.mode}</p>
      <p>Variant: {appearance.variant}</p>
      <p>Palette: {appearance.palette}</p>
    </div>
  );
}

export default App;
