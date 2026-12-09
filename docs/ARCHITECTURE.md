# NexusFlow Architecture

This document separates the running preview architecture from the intended IoT system. Only the preview flow is implemented today; device ingestion, persistence, rule execution, and alert delivery remain planned until requirements are confirmed.

## Current preview flow

```mermaid
flowchart LR
    Person[User] --> Browser[Browser dashboard]
    Browser -->|GET / and static assets| Server[Node.js preview server]
    Browser -->|GET /api/*| Router[HTTP route dispatcher]
    Browser -->|POST simulated devices and rules; PATCH rule status| Router
    Server --> Router
    Router --> Fixtures[(In-memory sample and session data)]
    Fixtures -->|JSON: summary, devices, telemetry, rules| Browser
    Router -->|unknown route or invalid query| Errors[JSON error response]
    Errors --> Browser
```

The server in `backend/server.js` uses Node.js built-ins only. It serves the files under `frontend/` and provides sample endpoints for health, summary, devices, telemetry, and rules. The frontend reads summary, device, telemetry, and rule data; it keeps built-in sample fallbacks for direct-file viewing or API failures. Demo device and rule changes are held in memory and reset when the server restarts. The values are illustrative, and the API is bound to `127.0.0.1` for local preview use.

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
| Dashboard | Display summary, device status, telemetry charts, and rule activity. | Reads sample APIs with fallbacks; device status filters, paging, rule management, and notification dialogs are interactive. |
| Preview server and API | Serve the frontend, provide sample JSON, and manage preview devices and rules. | Implemented for local preview; changes are in-memory, with no durable storage, hardware feed, or automated rule execution. |
| Ingestion adapter | Receive data from selected devices or a simulator and normalize it. | Planned; source and protocol not confirmed. |
| Telemetry storage | Retain readings and support time-range queries. | Planned; storage requirements not confirmed. |
| Rule evaluator | Compare validated readings with configured rules and produce events. | Planned; only sample rule records exist. |
| Notification adapter | Deliver rule events to agreed channels. | Optional planned component; channels not confirmed. |

## Current API boundary

The preview API exposes `GET /api/health`, `/api/summary`, `/api/devices`, `/api/telemetry`, and `/api/rules`, plus `POST /api/rules/validate` for validation without saving. Telemetry query parameters currently accept the sample metrics `temperature`, `humidity`, and `pressure`, and ranges `1H`, `6H`, and `24H`. Errors share a JSON shape with a stable code and readable message; invalid, repeated, and unsupported query parameters are rejected. These shapes are provisional and should evolve with confirmed requirements.
