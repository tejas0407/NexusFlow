# NexusFlow Architecture

This document describes the working local application and the later integration points for a deployed IoT system.

## Implemented local application flow

```mermaid
flowchart LR
    Person[User] --> Browser[Browser dashboard]
    Browser -->|GET / and static assets| Server[Node.js local server]
    Browser -->|GET, POST, PATCH, DELETE /api/*| Router[HTTP route dispatcher]
    Server --> Router
    Router --> Store[(Local JSON workspace store)]
    Store -->|Devices, rules, settings, activity| Router
    Router --> Evaluator[Rule evaluator]
    Evaluator --> Alerts[(Saved activity and alerts)]
    Router -->|Summary, devices, telemetry, rules, activity| Browser
    Router -->|unknown route or invalid query| Errors[JSON error response]
    Errors --> Browser
```

The server in `backend/server.js` uses Node.js built-ins only. It serves the files under `frontend/` and exposes the local API. It loads and saves devices, rules, settings, notifications, and activity in `backend/data/store.json`; that runtime data file is excluded from Git. The rule evaluator compares active rules with online and warning device readings. New matches create persisted alert and activity records. The simulation endpoint generates new sample readings, which update telemetry and run through the evaluator. The API binds to `127.0.0.1`. All included and generated readings are simulated; a physical device adapter is still an integration point.

## Intended end-to-end system (planned)

```mermaid
flowchart LR
    Device[IoT devices or simulator] -->|telemetry events| Ingest[Ingestion adapter]
    Ingest --> Validate[Validate and normalize readings]
    Validate --> Store[(Telemetry storage)]
    Validate --> Evaluator[Rule evaluator]
    Rules[(Rule definitions)] --> Evaluator
    Evaluator --> Events[(Alert and event records)]
    Store --> API[Application API]
    Events --> API
    DeviceRegistry[(Device registry)] --> API
    API --> UI[Dashboard and rule management UI]
    UI -->|queries and authorized changes| API
    Evaluator -->|optional actions, after requirements are agreed| Notify[Notification adapter]
```

This target flow is a design direction, not a statement that these components already exist. Confirm device protocols, telemetry fields and rates, rule conditions and actions, database, authentication, deployment, and acceptance criteria with the mentor before choosing concrete technologies or exposing the system beyond local development.

## Component responsibilities

| Component | Responsibility | Status |
|---|---|---|
| Dashboard | Display summary, device status, telemetry charts, rules, notifications, activity, and settings. | Functional against the local API, including device CRUD, simulated readings, rule controls, and saved preferences. |
| Local server and API | Serve the frontend, store workspace records, simulate readings, and evaluate rules. | Implemented with a local JSON store; no physical hardware connection or remote deployment. |
| Ingestion adapter | Receive data from selected devices or a simulator and normalize it. | Planned; source and protocol not confirmed. |
| Telemetry storage | Retain readings and support time-range queries. | Planned; storage requirements not confirmed. |
| Rule evaluator | Compare readings with configured rules and produce events. | Implemented locally for simulated readings; evaluates on reading, device, and rule changes. |
| Notification adapter | Deliver rule events to agreed channels. | In-app alert list and read state are implemented; external delivery channels remain planned. |

## Current API boundary

The local API exposes device, rule, activity, notification, setting, telemetry, and simulation endpoints. Rule validation is available without saving at `POST /api/rules/validate`. Telemetry metrics are `temperature`, `humidity`, `flow`, and `pressure`; supported ranges are `1H`, `6H`, and `24H`. Invalid, repeated, and unsupported query parameters are rejected. All device readings remain simulated until a hardware ingestion adapter is selected and connected.
