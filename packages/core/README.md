# @tago-io/custom-widget-core

Framework-agnostic core for TagoIO Custom Widget SDKs. Provides the postMessage bridge, external store, realtime strategies, type definitions, and utility functions shared by all framework adapters.

## Installation

```bash
npm install @tago-io/custom-widget-core
```

> Most consumers should install `@tago-io/custom-widget-react` instead, which re-exports everything from core.

## API

### WidgetStore

The central state manager. Handles communication with the TagoIO platform via postMessage and maintains widget state.

```typescript
import { WidgetStore } from "@tago-io/custom-widget-core";

const store = new WidgetStore({
  realtimeStrategy: "merge", // "replace" | "append" | "merge"
  realtimeMaxRecords: 1000, // "append" only: how many realtime blocks to keep, not records
  allowedOrigins: ["https://admin.tago.io"], // optional origin validation
});

store.initialize(); // sends ready signal to platform
store.subscribe(() => console.log(store.getSnapshot()));
```

`WidgetState.capabilities` holds the list the dashboard sends with the widget settings: the request operations it answers that older dashboards do not, today only `"call-endpoint"`. It is `null` until the dashboard's first message and empty when the dashboard sends no list. On a dashboard without `"call-endpoint"`, `callEndpoint` rejects with `unsupported` and sends nothing, so check the list to hide a control the dashboard cannot serve.

### MessageBridge

Low-level postMessage communication with origin validation and request/response correlation.

### Realtime Strategies

Pure functions for handling incoming realtime data:

- **replace** — swap entire array (latest snapshot)
- **append** — concatenate with FIFO cap (record-oriented; resource widgets should use `merge` or `replace`, since `append` does not dedupe resource blocks)
- **merge** — structural sharing, only new references for changed records (resource blocks are replaced wholesale)

### Utilities

```typescript
import {
  autoFillRecords,
  groupByVariable,
  groupByDevice,
  getLatestByVariable,
  formatValue,
  formatDate,
  shallowEqual,
} from "@tago-io/custom-widget-core";
```

### Types

All types are exported: `TWidget`, `TDataRecord`, `TDataRecordInput`, `TRealtimeData`, `TResource`, `TResourceGroup`, `TResourceEditInput`, `TEndpointCallOptions`, `TEndpointCallResult`, `TEndpointCallError`, `TEndpointCallErrorCode`, `TEndpointMethod`, `TEndpointQueryValue`, `TUserInformation`, `TAppearance`, `TAppearancePalette`, `TReadyOptions`, `WidgetState`, etc.
