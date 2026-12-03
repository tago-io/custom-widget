# @tago-io/custom-widget

The JavaScript SDK for building TagoIO Custom Widgets. Works with plain HTML, vanilla JS, or any framework — no build step required.

## Installation

### CDN (Recommended for beginners)

Include the SDK directly in your HTML file:

```html
<!DOCTYPE html>
<html>
  <head>
    <title>My Custom Widget</title>
    <script src="https://admin.tago.io/dist/custom-widget.min.js"></script>
    <link rel="stylesheet" href="https://admin.tago.io/dist/custom-widget.min.css" />
    <!-- OPTIONAL -->
  </head>
  <body>
    <script>
      window.TagoIO.onStart(function (widget) {
        console.log("Widget started!", widget);
      });

      window.TagoIO.ready();
    </script>
  </body>
</html>
```

### NPM

For projects using webpack or other build tools:

```bash
npm install @tago-io/custom-widget --save
```

Then import in your entry file:

```javascript
import "@tago-io/custom-widget";
import "@tago-io/custom-widget/dist/custom-widget.css"; // OPTIONAL
```

## Getting Started

Every custom widget follows the same basic pattern:

1. **Tell TagoIO your widget is ready** with `TagoIO.ready()`
2. **Receive data** through callbacks like `onStart`, `onRealtime`, etc.
3. **Send data** back to devices when needed

```javascript
// 1. Set up your callbacks first
window.TagoIO.onStart(function (widget) {
  console.log("Widget config:", widget);
});

window.TagoIO.onRealtime(function (data) {
  console.log("New data:", data);
});

window.TagoIO.onError(function (error) {
  console.error("Error:", error);
});

// 2. Signal that your widget is ready
window.TagoIO.ready();
```

## API Reference

The SDK exposes everything through the global `window.TagoIO` object.

### Initialization

| Function                   | Direction   | Description                                                                                                                                                                                 |
| -------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TagoIO.ready(options?)`   | You send    | Tells TagoIO your widget has finished loading. **Must be called** to activate your widget. `options.features` opts into host features, such as `"color-scheme"` ([Appearance](#appearance)) |
| `TagoIO.onStart(callback)` | You receive | Called when TagoIO starts your widget. Provides configuration, variables, and settings.                                                                                                     |
| `TagoIO.onError(callback)` | You receive | Called when the dashboard reports a failed request ([Error Handling](#error-handling)).                                                                                                     |

### Data Operations

> **Note**: These operations only work with data that is within the Custom Widget's configured settings and permissions.

| Function                                  | Direction | Description                                                                                                                                                   |
| ----------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TagoIO.sendData(data, callback)`         | You send  | Send one record or an array to the devices bound to the widget ([Sending Data](#sending-data))                                                                |
| `TagoIO.editData(data, callback)`         | You send  | Change stored records: each needs its `id`, its `variable`, the new `value` and the record's device ([Editing and deleting data](#editing-and-deleting-data)) |
| `TagoIO.deleteData(data, callback)`       | You send  | Delete stored records, given as `"<recordId>:<deviceId>"` strings ([Editing and deleting data](#editing-and-deleting-data))                                   |
| `TagoIO.editResourceData(data, callback)` | You send  | Edit platform resource rows (devices, users, entities)                                                                                                        |
| `TagoIO.refreshResources()`               | You send  | Ask the dashboard to load the widget's resource rows again. No reply: any rows it loads arrive through `onRealtime`                                           |

`sendData`, `editData`, `deleteData` and `editResourceData` return a Promise, or `undefined` when you pass a `callback`, which then receives `(data)` on success and `(null, error)` on failure.

### Real-time Events

| Function                                  | Direction   | Description                                                                                                                                            |
| ----------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TagoIO.onRealtime(callback)`             | You receive | Called with every data and resource block the widget has, each time that set changes ([Working with Real-time Data](#working-with-real-time-data))     |
| `TagoIO.onSyncUserInformation(callback)`  | You receive | Called after each `ready()` with the viewer's token, language, runURL and preferences                                                                  |
| `TagoIO.onSyncAppearance(callback)`       | You receive | Called with the app's mode, variant and palette when the widget starts and on every change ([Appearance](#appearance))                                 |
| `TagoIO.onSyncBlueprintDevices(callback)` | You receive | Called when the dashboard sends blueprint device data. Read the selected devices from the widget's variables ([Blueprint Devices](#blueprint-devices)) |

### Utilities

| Function                                   | Description                                                                                                                                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TagoIO.openLink(url)`                     | Open a dashboard in the same tab or a web page in a new tab ([Navigation](#navigation))                                                                                                                       |
| `TagoIO.closeModal()`                      | Close the modal a header button opened the widget in. Does nothing on a dashboard tile                                                                                                                        |
| `TagoIO.runAnalysis(scope)`                | Run the Analysis selected in the widget settings, with `scope` as its input. No reply ([Running an Analysis](#running-an-analysis))                                                                           |
| `TagoIO.callEndpoint(endpointID, options)` | Call an Analysis Endpoint with the viewer's session. Returns a Promise of `{ status, headers, body }` for every HTTP status except a redirect ([Calling an Analysis Endpoint](#calling-an-analysis-endpoint)) |
| `TagoIO.autoFill`                          | `true` by default: `sendData` and `editData` fill each record's `device` and `origin` from the widget's bound variables                                                                                       |

## Working with Real-time Data

Each `onRealtime` call carries every block the widget has, not only what changed, so rebuild your view from it instead of appending to what you have. Data blocks hold their records in `result`. Resource blocks (device, user and entity rows) have `resource` instead of `data`.

```javascript
window.TagoIO.onRealtime(function (data) {
  data.forEach(function (dataGroup) {
    // Resource blocks hold rows, not data records.
    if (dataGroup.resource || !dataGroup.result) {
      return;
    }
    dataGroup.result.forEach(function (dataPoint) {
      console.log("Variable:", dataPoint.variable);
      console.log("Value:", dataPoint.value);
      console.log("Time:", dataPoint.time);
    });
  });
});
```

## Sending Data

With `autoFill` on (the default), a record needs only its `variable` and `value`: the SDK adds `device` and `origin` from the widget's binding for that variable, and `bucket` when the binding has one.

```javascript
// No request times out by itself, and some never get an answer (see the notes below).
function withTimeout(promise, ms) {
  let timeoutId;
  const timeout = new Promise(function (resolve, reject) {
    timeoutId = setTimeout(function () {
      reject(new Error("No reply from TagoIO after " + ms / 1000 + " seconds."));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(function () {
    clearTimeout(timeoutId);
  });
}

async function sendSensorData() {
  try {
    const reply = await withTimeout(
      window.TagoIO.sendData({ variable: "temperature", value: 25.5, unit: "°C" }),
      10000
    );
    console.log("Data stored:", reply.result);
  } catch (error) {
    // A refused write rejects with the dashboard's reply, { status: false, message }.
    console.error("Not confirmed:", error.message);
  }
}
```

Plan for the following:

- **Send after `onStart`, and only bound variables.** The SDK drops a record whose variable is not bound to the widget, and when it drops every record, the promise rejects with `"No records to process"`. Before `onStart`, no variable is bound yet, and the dashboard ignores a request until it has handled `ready()`, so a call made that early may never settle.
- **A variable bound on several devices is written to each.** The SDK makes one record per device the variable is bound on. To write to one device only, turn `autoFill` off and pass `origin` ([Editing and deleting data](#editing-and-deleting-data)).
- **A refused write rejects.** When the platform refuses a request, the promise rejects with the dashboard's reply, `{ status: false, message }`. A resolved promise means every request succeeded, and `result` holds one `{ status: "fulfilled", value }` entry per API call the dashboard made to store the records, not one per record.
- **Keep a timeout for requests that get no answer.** No request times out by itself. The dashboard ignores a request it gets before handling `ready()`, and an older host, such as a TagoDeploy instance that has not been updated, may leave a refused request unanswered. Race each call against a timer, as `withTimeout` does. On a current host, a refusal rejects the promise long before the timer fires.
- **Rejections are plain objects.** The dashboard's reply, `{ status: false, message }`, is not an `Error`, so read `error.message`. A record whose `variable`, `origin` and `bucket` match none of the widget's bindings gets `"Invalid variable"`. The same reply also reaches `onError`.

## Editing and deleting data

Edit and delete the records `onRealtime` delivers. `editData` takes each record's `id` and `variable` with the new `value`, addressed to the record's device. `deleteData` takes `"<recordId>:<deviceId>"` strings, one or an array, so one call can delete records from several devices.

```javascript
// withTimeout is the helper from Sending Data.
let bindings = [];
// The SDK keeps one onStart handler, so set bindings in yours.
window.TagoIO.onStart(function (widget) {
  bindings = widget.display.variables;
});

async function changeValue(record, value) {
  try {
    // Address the edit to the device that holds the record (see below).
    const binding = bindings.find(function (item) {
      return item.variable === record.variable && item.origin.id === record.device;
    });
    if (!binding) {
      throw new Error("The record's device is not bound to the widget.");
    }
    const edit = {
      id: record.id,
      variable: record.variable,
      value: value,
      device: binding.origin.id,
      origin: binding.origin.id,
      bucket: binding.origin.bucket,
    };
    await withTimeout(window.TagoIO.editData(edit), 10000);
    console.log("Saved");
  } catch (error) {
    // A missing binding, a refusal or a timeout. After a timeout, the edit may still go through.
    console.error("Not confirmed:", error.message);
  }
}

async function removeRecord(record) {
  try {
    await withTimeout(window.TagoIO.deleteData(record.id + ":" + record.device), 10000);
    console.log("Deleted");
  } catch (error) {
    console.error("Not confirmed:", error.message);
  }
}
```

To choose the device yourself, turn `autoFill` off. `sendData` and `editData` then send records exactly as you write them, and the dashboard accepts a record only when its `variable`, `origin` and `bucket` match one of the widget's bindings, so copy them from `widget.display.variables`:

```javascript
window.TagoIO.autoFill = false;

// bindings is set in onStart, as in the example above.
function sendToDevice(deviceId, value) {
  const binding = bindings.find(function (item) {
    return item.variable === "temperature" && item.origin.id === deviceId;
  });
  if (!binding) {
    throw new Error("temperature is not bound to device " + deviceId);
  }
  return window.TagoIO.sendData({
    variable: "temperature",
    value: value,
    origin: binding.origin.id,
    bucket: binding.origin.bucket,
  });
}
```

Plan for the following:

- **`editData` goes through `autoFill` like `sendData`.** The record's variable must be bound to the widget, and a variable bound on several devices sends one copy of the edit per device. `deleteData` ignores `autoFill`: each string names its device.
- **Address each edit to the record's device.** When a copy of an edit goes to a device that does not hold the record, the platform refuses the call, and the copies it handled before that one stay saved. Pass the `device`, `origin` and `bucket` of the binding for the record's device, as `changeValue` does: every copy then goes to the device that holds the record. When no binding matches that device, do not send the edit.
- **Addressed edits can still repeat.** With the variable bound on several devices, the record's device gets one identical copy per binding. That is redundant but correct. To send a single copy, turn `autoFill` off: `changeValue` already passes `origin`.
- **With `autoFill` off, every record needs `origin`.** A record without it makes the call throw before any Promise exists, so `.catch()` never sees the error: wrap the call in `try`/`catch`.
- **A refused edit or delete rejects.** The promise rejects with the dashboard's reply, `{ status: false, message }`, where `message` is the platform's error or `"Failed to edit"` / `"Failed to delete"`. A resolved promise means the platform accepted the change.
- **Keep confirmed changes on screen.** Realtime may not bring an edit or a delete back, and a later push can still carry the old record. Apply what you confirmed on top of each new snapshot while realtime still shows the value from before the save, as `edit-delete-data.html` does.

## Editing Resources

The payload identity key depends on the resource type. Only columns listed in the resource's `editable` array are accepted; the platform enforces this server-side.

```javascript
async function saveRows() {
  // Device row: identity key is `device`
  await window.TagoIO.editResourceData({ device: "DEVICE_ID", name: "New name", "tags.type": "sensor" });

  // User row: identity key is `user`
  await window.TagoIO.editResourceData({ user: "USER_ID", phone: "+1 555 0100" });

  // Entity row: row `id` plus the entity block id (resource.id)
  await window.TagoIO.editResourceData({ id: "ROW_ID", entity: "ENTITY_ID", status: "closed" });
}
```

Plan for the following:

- **Keep entity rows and device or user rows in separate calls.** The dashboard sends all the rows of one call to a single endpoint.
- **Rows do not update by themselves.** After a save, call `refreshResources()` to load device, user and entity_list rows again. Nothing replies to it, and any rows it loads arrive through `onRealtime`.
- **Check entity results.** An entity edit can resolve even when the platform refused it: `result.status` holds the HTTP status, and `result.data` the API answer, which can carry `status: false`.
- **Stop waiting after a while.** The promise settles only when the dashboard answers, so race it against a timeout, as in [Sending Data](#sending-data).

## Running an Analysis

`runAnalysis(scope)` runs the Analysis selected in the widget settings, under **Options** > **Run analysis when sending data**. The widget gets the ID of that Analysis in `widget.analysis_run`.

```javascript
// Markup: <button id="run" type="button" disabled>Run Analysis</button>
// The SDK keeps one onStart handler, so do this in yours.
window.TagoIO.onStart(function (widget) {
  // The dashboard ignores runAnalysis while no Analysis is selected.
  document.getElementById("run").disabled = !widget.analysis_run;
});

document.getElementById("run").addEventListener("click", function () {
  // The Analysis receives this array as its scope.
  window.TagoIO.runAnalysis([{ zone: "north" }]);
});
```

Plan for the following:

- **Nothing runs without a selected Analysis.** The dashboard ignores the call while `widget.analysis_run` is empty, so keep the control disabled until it is set.
- **No reply comes back.** `runAnalysis` returns nothing, and the widget never learns whether the Analysis ran or failed. To show a result, have the Analysis write to a variable the widget reads, and watch `onRealtime` for the new record.
- **Send the scope as an array of plain objects.** The Analysis receives that array as its `scope`. A single object arrives wrapped in an array, and a string does not arrive as sent. The dashboard removes the `source`, `displayValue` and `orderingValue` keys from each item, and an item with `source: "entity"` arrives rewritten as `{ entity: origin, [variable]: value }`, with a falsy `value` sent as `""`, so leave those keys out.

## Calling an Analysis Endpoint

`callEndpoint(endpointID, options)` calls the Endpoint of a Luau Analysis through the dashboard, which makes the call with the viewer's session, so no token goes in your code. `endpointID` is the Analysis ID, the one in its Endpoint URL. The Promise resolves with the Endpoint's answer, `{ status, headers, body }`, for every HTTP status except a redirect, and rejects with a plain `{ code, message }` object only when the call did not complete. There is no callback form.

| Option   | Default | Description                                                                                                                              |
| -------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `method` | `"GET"` | `"GET"`, `"POST"`, `"PUT"`, `"PATCH"` or `"DELETE"`                                                                                      |
| `path`   | `"/"`   | Below the Endpoint root, such as `"/setpoint"`. The dashboard refuses `.` and `..` segments                                              |
| `query`  | None    | A plain object of strings, finite numbers and booleans, sent as text. An array repeats its key, and a key set to `undefined` is left out |
| `body`   | None    | A JSON value, encoded with JSON's rules. Not allowed with `GET`, the default `method`                                                    |

The call below saves a setpoint through the Analysis from the [Validate a Custom Dashboard form](https://docs.tago.io/docs/tagoio/analysis/endpoints/recipes/validate-dashboard-form) recipe, which stores a value from 5 to 30 and answers `422` with a field error otherwise.

```javascript
// Markup: <form id="settings" novalidate> with <input name="setpoint" value="22" /> and
// <button type="submit" disabled>Save</button>, then <p id="feedback" role="status"></p>.
// The Analysis ID, the 24-character ID in its Endpoint URL.
const ENDPOINT_ID = "YOUR_ANALYSIS_ID";
const form = document.getElementById("settings");
const feedback = document.getElementById("feedback");

window.TagoIO.onStart(function () {
  // Until the widget settings arrive, callEndpoint rejects with not_ready.
  form.querySelector("button").disabled = false;
});

form.addEventListener("submit", async function (event) {
  event.preventDefault();
  form.querySelector("button").disabled = true;
  const setpoint = form.elements.setpoint.value;
  let answer;
  try {
    answer = await window.TagoIO.callEndpoint(ENDPOINT_ID, {
      method: "POST",
      path: "/setpoint",
      body: { setpoint: setpoint },
    });
  } catch (error) {
    // The call did not complete: error is a plain { code, message } object.
    feedback.textContent = "Not completed (" + error.code + "): " + error.message;
    return;
  } finally {
    form.querySelector("button").disabled = false;
  }
  // Every HTTP status except a redirect resolves, so check it before reading the body.
  if (answer.status === 422) {
    feedback.textContent = (answer.body && answer.body.errors && answer.body.errors.setpoint) || "Invalid setpoint.";
  } else if (answer.status >= 400) {
    feedback.textContent = (answer.body && answer.body.error) || "Request failed (" + answer.status + ").";
  } else {
    feedback.textContent = "Saved: " + ((answer.body && answer.body.setpoint) || setpoint) + " C";
  }
});
```

The promise rejects with one of these codes:

| `code`        | When                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bad_request` | `endpointID` is not a 24-character ID; `options` or its `query` is not a plain object; a `query` value is not a string, a finite number or a boolean; a `body` comes with `GET`, holds a value JSON cannot encode, such as a `BigInt`, or one JSON would send wrong, such as a `Map` or a top-level `Date`; `options` holds a value a message cannot carry; or the dashboard refused the request, such as an unknown `method` or a `.` or `..` path segment. The Endpoint did not run |
| `api_error`   | The dashboard could not complete the call: the Endpoint answered with a redirect, the network failed, or the reply was malformed. The Endpoint may have run, as it does before a redirect                                                                                                                                                                                                                                                                                             |
| `not_ready`   | The widget settings have not arrived yet. Nothing is sent                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `unsupported` | The dashboard does not support Endpoint calls from custom widgets. Nothing is sent                                                                                                                                                                                                                                                                                                                                                                                                    |
| `aborted`     | The SDK stopped before the dashboard answered. `window.TagoIO` runs for the life of the page, so a JavaScript widget does not get this code                                                                                                                                                                                                                                                                                                                                           |

Branch on `code`, and keep a default branch: a newer dashboard can send a code this table does not list.

Plan for the following:

- **Read `status` first.** Every HTTP answer except a redirect resolves, 4xx and 5xx included, and a script that runs longer than 30 seconds answers `504`. `body` is parsed when the response is JSON and is text otherwise, and `headers` holds the response headers the browser can read, with lowercase names. [Limits and errors](https://docs.tago.io/docs/tagoio/analysis/endpoints/using-endpoints#limits-and-errors) lists what each status means.
- **The Run user needs Call Endpoint.** The dashboard always sends the viewer's token, so in TagoRUN the Run user needs **Call Endpoint** on the Analysis in Access Management, separate from **Run Analysis**. Without it the answer is `404`, even on a Public Endpoint ([Choose who can call](https://docs.tago.io/docs/tagoio/analysis/endpoints/using-endpoints#choose-who-can-call)).
- **Call on a user action, not on a timer or on every realtime update.** Every Endpoint call on the profile counts toward one allowance that all its callers share, 60 calls a minute on the Free plan, and a `429` answer means it ran out.
- **Send a JSON value;** a string is sent as text/plain, so the Analysis gets `scope` as nil and reads `context.request.body`. Any other value is encoded with JSON's rules: `toJSON()` applies, as for a `Date` inside an object, and a value JSON cannot encode, such as a `BigInt`, rejects with `bad_request`. A value whose JSON is a bare string, such as a top-level `Date`, rejects too, because the dashboard would send it as text: put it in an object.
- **Convert a `FormData` or a `Map` to a plain object.** JSON writes a `FormData`, `Map`, `Set`, `Blob`, or a class instance that keeps its data in private fields, as `{}`, so a body that holds one, at any depth, rejects with `bad_request` instead of reaching the Analysis empty. Convert it first, for example with `Object.fromEntries(formData)`. A class instance with fields is sent as its fields.
- **Dashboards without the operation reject with `unsupported`.** With the widget settings, the dashboard lists the request operations it answers that older dashboards do not, today only `"call-endpoint"`. On one without Endpoint calls for widgets, such as a TagoDeploy instance on an earlier Admin build, `callEndpoint` rejects at once and sends nothing.
- **No custom headers, and redirects are refused.** The dashboard sends the viewer's token and, for a JSON body, `Content-Type: application/json`, and nothing else. An Endpoint that answers with a redirect still ran, but the call rejects with `api_error` and the redirect is not followed. To send the viewer elsewhere, return the URL in JSON and pass it to `openLink`.
- **Rejections never reach `onError`.** They settle only that call's promise, so catch them where you call.

## Blueprint Devices

`onSyncBlueprintDevices` receives blueprint device settings and selections when the dashboard sends them. A blueprint dashboard delivers the selected devices in the widget's variables, so read them there: each `origin.id` is the device selected for that variable's blueprint device, and it is `undefined` until the viewer selects one.

```javascript
// The SDK keeps one onStart handler, so do this in yours.
window.TagoIO.onStart(function (widget) {
  widget.display.variables.forEach(function (item) {
    console.log(item.variable, "comes from device", item.origin.id);
  });
});
```

## User Information

User information arrives once after each `ready()`, right after `onStart`. A theme switch does not send it again: [`onSyncAppearance`](#appearance) follows the appearance. `token` is the viewer's own session token: keep it out of logs and third-party requests.

```javascript
window.TagoIO.onSyncUserInformation(function (userInfo) {
  console.log("User language:", userInfo.language);
  console.log("Has token:", !!userInfo.token);
  console.log("Run URL:", userInfo.runURL);
});
```

## Appearance

`onSyncAppearance` tells the widget which look the app is showing, so it can match the surrounding page:

```javascript
window.TagoIO.onSyncAppearance(function (appearance) {
  // appearance = { mode: "dark", variant: "default", palette: "default" }
  document.documentElement.dataset.mode = appearance.mode;
  document.documentElement.dataset.palette = appearance.palette;
});
```

| Field     | Type                                                         | Meaning                                                                                        |
| --------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `mode`    | `"light" \| "dark"`                                          | The mode the app shows. With System, it is what the OS resolves to, never `"system"`           |
| `variant` | `string`                                                     | The variant the viewer or builder picked. See below                                            |
| `palette` | `"default" \| "high-contrast" \| "eye-comfort" \| "classic"` | The base palette the variant is built on. One this SDK version does not know reads `"default"` |

The callback runs when the widget starts and again on every change, such as the viewer switching mode, with no reload. It does not replay for a callback you register after the first value arrived, so register it before `ready()`. A host that predates this feature sends no appearance: the callback never fires, so keep a default look until it does.

### Variants are different in TagoRUN and Admin

`variant` and `palette` do not mean the same thing everywhere:

- In Admin, `variant` is one of Admin's four variants: `default`, `high-contrast`, `eye-comfort` or `classic`.
- In a TagoRUN app, `variant` is `default` or the ID of a variant the builder named. Do not match it against a fixed list.
- `palette` is the shared vocabulary: the base palette (`default`, `high-contrast`, `eye-comfort` or `classic`) that the variant is built on. Branch on `palette` when you only need to know what the colors look like.
- Embedded dashboards (Embed) always report `light`, `default` and `default`.

### Following the app's color scheme in CSS

By default the widget's iframe keeps `color-scheme: normal`, so a page that declares no color scheme keeps a transparent background in dark mode. To have the iframe follow the app, opt in when you call `ready()`:

```javascript
window.TagoIO.ready({ features: ["color-scheme"] });
```

With the opt-in, the iframe and your page's root element both follow the app's mode. The SDK sets `color-scheme` on the root for you when the first appearance arrives and on every change, then tells the host, which switches the iframe to match. Do not declare a color scheme yourself. `light-dark()`, system colors and form controls then follow the app. Keeping the root on the same scheme as the iframe also keeps a page that paints no background of its own transparent: if they disagree, Chrome and Safari paint an opaque backdrop behind the widget.

`prefers-color-scheme` follows the app only in engines that pass the iframe's color scheme down, which today means Safari and the TagoRUN iOS app. In Chrome it follows the operating system, and so does the TagoRUN Android app, which runs TagoRUN in Android System WebView (Chromium). Firefox is untested. Read the mode from the SDK, and style with `light-dark()` or the mode value rather than `prefers-color-scheme` alone.

```css
body {
  background: light-dark(#ffffff, #14161a);
  color: light-dark(#14161a, #f2f3f5);
}
```

The optional stylesheet from [Installation](#installation) paints a white body and light form fields in both modes. If you load it and opt in, override those rules after it, so the page follows the app:

```css
body {
  background-color: transparent;
  color: CanvasText;
}

input,
select,
textarea {
  background-color: Field;
  color: FieldText;
}
```

Without the opt-in, use `onSyncAppearance` and set your own colors. The [appearance.html](./examples/appearance.html) example shows both.

## Navigation

`openLink(url)` asks the dashboard to open a link, and `closeModal()` asks it to close the modal the widget is in. Both return nothing, and no reply comes back.

```javascript
// Markup: three <button type="button"> elements with the ids used below.
// A dashboard, in the same tab. The query string preselects a blueprint device on it.
document.getElementById("open-dashboard").addEventListener("click", function () {
  window.TagoIO.openLink("/dashboards/info/DASHBOARD_ID?IDENTIFIER=DEVICE_ID");
});

// A web page, in a new tab.
document.getElementById("open-docs").addEventListener("click", function () {
  window.TagoIO.openLink("https://docs.tago.io/docs/tagoio/widgets/custom-widget/");
});

// The modal a header button opened this widget in.
document.getElementById("close").addEventListener("click", function () {
  window.TagoIO.closeModal();
});
```

Plan for the following:

- **Dashboards open in the same tab.** A link that contains `/dashboards/info/<dashboardId>` opens that dashboard in the current tab, without a page reload, and keeps the query string. The dashboard drops everything before `/dashboards/`, so the relative form works on the Admin, TagoRUN and TagoDeploy domains alike. Keep `/info/`: the `/dashboards/<id>` address the browser bar shows is not treated as a dashboard link.
- **Blueprint devices are picked by Identifier.** To preselect a device on a blueprint dashboard, add `?<identifier>=<deviceId>` to the link, where `<identifier>` is the Identifier of one of that dashboard's blueprint devices.
- **Web pages open in a new tab.** Any other full `https://` URL opens in a new tab. The dashboard page opens that tab, and browsers block it when the click was not recent, so call `openLink` in the click handler itself, not after awaiting a request or a timer.
- **Some links are not supported.** These do nothing useful: Admin pages other than dashboards (`https://admin.tago.io/devices/<id>`), `mailto:` and `tel:` links, bare e-mail addresses, and relative paths that are not dashboard links. In a dashboard embedded in another site, `openLink` does nothing at all. In the TagoRUN mobile app, or a custom-branded app built on it, the dashboard hands the link to the app.
- **`closeModal` only closes a widget modal.** A header button set to open a widget shows it in a modal, and `closeModal` closes that modal. On a dashboard tile it does nothing, and the widget cannot tell which of the two it is in. A header button set to open an iframe loads the page in a plain iframe, where `onStart` never fires and `closeModal` does nothing.
- **Closing removes the widget from the page.** Let a pending `sendData` or `editData` call settle before `closeModal`, or its reply is lost.

## Scanning QR codes and barcodes

A widget can ask the dashboard to scan a QR code or a barcode. In the TagoRUN mobile app, or a custom-branded app built on it, the app's own scanner opens. In a browser, whether TagoRUN on the web, Admin, or a widget embedded in another page, the page around the widget opens a camera scanner. The SDK does not wrap the scanner, so both the request and the reply are plain `postMessage`. The SDK's own listener ignores them, so a listener of your own runs alongside it.

```javascript
// Ask for a scan from a click on a <button id="scan">: in a browser, the request opens the camera.
document.getElementById("scan").addEventListener("click", function () {
  window.parent.postMessage({ method: "barcode" }, "*");
});

window.addEventListener("message", function (event) {
  // Only the host page answers, and it is this widget's parent window. Opened on its own,
  // `window.parent` is this page itself, so no message is a reply.
  if (window.parent === window || event.source !== window.parent) {
    return;
  }

  // The reply echoes the method you asked for. `data` holds the decoded string, or "" if the user canceled.
  if (event.data && event.data.method === "barcode") {
    if (event.data.data) {
      console.log("Scanned:", event.data.data);
    } else {
      console.log("Scan canceled");
    }
  }
});
```

Either method reads QR codes and 1D barcodes. The TagoRUN app may shape its scan window to the method, a square for `qrcode` and a wide strip for `barcode`, so ask for the one that matches the code. The reply echoes the method: a widget that asks for `barcode` is answered with `barcode`.

Plan for the following:

- **In a browser, the scanner needs a camera.** It also needs the user's permission to use it. Without either, the scanner shows an error and the user can only cancel. A page loaded inside another page's `<iframe>`, such as a widget embedded with the embed code from Admin, also needs `allow="camera"` on every `<iframe>` around it, and every page around it served over HTTPS.
- **The reply comes when the user is done.** It arrives once the user scans a code or cancels, and a cancel answers with an empty `data`. An older host or app may never answer, so give the user a way to stop waiting instead of treating a slow reply as a failure.
- **The reply carries no `key`.** The SDK matches data-operation replies by the `key` it sends, but a scan reply never carries one, so it cannot be matched to its request. Keep a single request in flight, since one sent while a scan is open may get no answer of its own, and ignore a reply you are no longer waiting for.

The [`scan-code.html`](./examples/scan-code.html) example adds the rest: one request at a time, a way to stop waiting, and late replies ignored.

## TypeScript Support

`@tago-io/custom-widget` ships no type declarations, so `window.TagoIO` has no type in a TypeScript project. The data types it works with, such as `TWidget`, `TRealtimeData` and `TDataRecord`, are typed in `@tago-io/custom-widget-core`. Install it and declare the members you call:

```bash
npm install @tago-io/custom-widget-core --save-dev
```

```typescript
import "@tago-io/custom-widget";
import type { TRealtimeData, TWidget } from "@tago-io/custom-widget-core";

declare global {
  interface Window {
    TagoIO: {
      onStart(callback: (widget: TWidget) => void): void;
      onRealtime(callback: (data: TRealtimeData[]) => void): void;
      ready(): void;
    };
  }
}

window.TagoIO.onStart((widget) => {
  widget.display.variables.forEach((variable) => {
    console.log(`Variable: ${variable.variable}, Device: ${variable.origin.id}`);
  });
});

window.TagoIO.ready();
```

Declare `callEndpoint` the same way, as `callEndpoint<TBody = unknown>(endpointID: string, options?: TEndpointCallOptions): Promise<TEndpointCallResult<TBody>>` with the types from the same package, and read a rejection with `error as TEndpointCallError`.

The React SDK, `@tago-io/custom-widget-react`, ships its own type declarations.

## Error Handling

`onError` receives every failure the dashboard reports with `status: false`, except the ones that answer `callEndpoint`, which reject only that call's promise. A failure that answers another call carries that call's `key` and also rejects its promise, so you can handle it where you make the call. A record whose `variable`, `origin` and `bucket` match none of the widget's bindings gets `"Invalid variable"`, and a call whose records the SDK dropped gets `"No records to process"`. The dashboard ignores a request it gets before handling `ready()`, and an older host, such as a TagoDeploy instance that has not been updated, may leave a failure unanswered or answer it without the `key`, as it does with `"Failed to delete"`. Only `onError` sees such a failure, if anything does, and its call never settles, so race calls against a timer, as `withTimeout` does in [Sending Data](#sending-data).

```javascript
window.TagoIO.onError(function (error) {
  console.error("Widget error:", error.message);
  // Show something to the user so they know what happened
});
```

## Performance Tips

- Rebuild your view from each `onRealtime` call instead of appending to it: every call carries the full data set
- Throttle high-frequency updates to avoid UI jank
- Clean up timers and event listeners when the widget is destroyed
- Limit stored data to prevent memory issues

## Examples

This package includes HTML examples in the [`examples/`](./examples/) folder:

| Example                 | What it shows                                          |
| ----------------------- | ------------------------------------------------------ |
| `basic-widget.html`     | Minimal setup and widget lifecycle                     |
| `read-data.html`        | Displaying real-time device data                       |
| `read-resource.html`    | Read platform resources (device list, users, entities) |
| `read-widget-info.html` | Widget config, user info, and blueprint devices        |
| `read-entity.html`      | Complex structured data handling                       |
| `send-data.html`        | Sending data back to devices                           |
| `time-interval.html`    | Time-based data analysis                               |
| `custom-units.html`     | Unit conversions and formatting                        |
| `scan-code.html`        | Scanning a QR code or barcode                          |
| `edit-delete-data.html` | Editing and deleting the records a widget receives     |
| `edit-resource.html`    | Editing device, user and entity rows, then refreshing  |
| `navigation.html`       | Opening dashboards and web pages, closing a modal      |
| `run-analysis.html`     | Running the widget's Analysis, showing what it writes  |
| `call-endpoint.html`    | Saving a setpoint through an Analysis Endpoint         |
| `appearance.html`       | Following the app's mode, variant and palette          |

## External Project Examples

- [Boilerplate Project](https://github.com/tago-io/custom-widget-boilerplate) — Basic boilerplate using Preact
- [SendData Widget](https://github.com/tago-io/custom-widget-example-send-data) — Sending data from a Custom Widget
- [Wizard Widget](https://github.com/tago-io/custom-widget-example-wizard) — Multi-step wizard demo
- [ECharts Custom Gauge](https://github.com/tago-io/custom-gauge-tutorial) — Custom gauge with ECharts

## License

Apache-2.0 — see [LICENSE.md](../../LICENSE.md) for details.
