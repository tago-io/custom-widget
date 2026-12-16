/**
 * Viewer Example
 *
 * The host tells the page who is looking: the account in Admin, the Run user in TagoRUN, or `anonymous` for the
 * TagoRUN Anonymous User. This component greets the viewer, shows the time in their timezone, and offers "Edit alert rules" only
 * to the account and to Run users tagged role=admin.
 *
 * This only picks a screen. The server still checks every query and Endpoint call against the viewer's session, so the
 * save behind that button must be refused for anyone else too.
 */

import { DashboardProvider, type TDashboardViewer, useDashboardViewer } from "@tago-io/custom-dashboard-react";
import React, { useState } from "react";

function App() {
  return (
    <DashboardProvider>
      <ViewerScreen />
    </DashboardProvider>
  );
}

/** A Run user can carry the same key twice, so look for the pair rather than building a map. */
function hasTag(viewer: TDashboardViewer, key: string, value: string): boolean {
  return viewer.type !== "anonymous" && (viewer.tags ?? []).some((tag) => tag.key === key && tag.value === value);
}

function canEditRules(viewer: TDashboardViewer | null): boolean {
  if (!viewer) return false;
  return viewer.type === "account" || (viewer.type === "run_user" && hasTag(viewer, "role", "admin"));
}

/** The host sends an IANA zone name. A browser that does not know it throws, so fall back to the browser's zone. */
function formatNow(timezone?: string): string {
  const options: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };
  try {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone: timezone }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat(undefined, options).format(new Date());
  }
}

function ViewerScreen() {
  const viewer = useDashboardViewer();
  const [opened, setOpened] = useState(false);
  const style = { padding: 20, fontFamily: "system-ui, sans-serif" };

  // No controls until the host names the viewer: it may be someone who must not see them.
  if (!viewer) {
    return <p style={style}>Waiting for the dashboard host.</p>;
  }

  if (viewer.type === "anonymous") {
    return (
      <div style={style}>
        <h2>Welcome</h2>
        <p>You are not signed in, so this screen is read-only.</p>
        <p>{formatNow()}</p>
      </div>
    );
  }

  // React renders names and tags as text, which is what they must stay: whoever filled them in chose them.
  return (
    <div style={style}>
      <h2>Hello, {viewer.name || "there"}</h2>
      <p>
        Your time: {formatNow(viewer.timezone)} ({viewer.timezone})
      </p>
      <p>
        Tags:{" "}
        {viewer.tags === null
          ? "not reported by this host"
          : viewer.tags.map((tag) => `${tag.key}=${tag.value}`).join(", ") || "none"}
      </p>

      {canEditRules(viewer) && <button onClick={() => setOpened(true)}>Edit alert rules</button>}
      {opened && (
        <p>The alert rules editor opens here. Saving still goes through the server, which checks your access.</p>
      )}

      {viewer.type === "run_user" && viewer.tags === null && (
        <p style={{ color: "#6b6b76" }}>
          This host does not report your tags, so this page cannot tell your role and shows the read-only screen.
        </p>
      )}
    </div>
  );
}

export default App;
