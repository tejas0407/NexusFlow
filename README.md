# NexusFlow

**NexusFlow: Visual IoT Telemetry & Rule Engine** is Tejas Vikram Singh's Infotact Solutions internship project.

## Status

The repository includes assignment notes, an architecture overview, a starter plan, and a responsive dashboard prototype. Summary cards, device list, telemetry charts, device filters, and sample rule management use the local preview API, with built-in sample fallbacks. Real device integrations, automated rule execution, and final requirements remain to be confirmed.

## Project at a glance

- **Internship domain:** Web Development
- **Internship role:** Associate L1 Intern
- **Internship dates:** 10 November–10 December 2026 (dates stated in the assignment letter)
- **Internship duration field:** 3 months
- **Project completion duration field:** 1 month
- **Project:** NexusFlow: Visual IoT Telemetry & Rule Engine

The assignment letter contains both the one-month project completion field and the three-month duration field. These are recorded as written; confirm the intended delivery schedule with the mentor.

## Initial documents

- [Project brief](docs/PROJECT_BRIEF.md)
- [Architecture flow](docs/ARCHITECTURE.md)
- [Preview API contract](docs/API.md)
- [Starter roadmap](docs/ROADMAP.md)
- [Ten-section execution plan](docs/10_DAY_EXECUTION_PLAN.md)
- [Frontend dashboard](frontend/index.html)

## Getting started

Run `node backend/server.js` from the repository root and open `http://127.0.0.1:4173` to view the frontend with the local preview API. The server uses Node.js built-ins and needs no package installation. Summary cards, device list, and telemetry chart controls use the API when it is available and switch to built-in sample values when opened directly or when the API is unavailable. You can add simulated devices and sample rules, change rule status, filter and page through devices, and open sample notifications. Mutations last only for the current server session and reset when it restarts; no live IoT feeds or durable storage are connected yet. Keep credentials and private configuration out of Git; use an example environment file for variable names.

### Preview API

- `GET /api/health`
- `GET /api/summary`
- `GET /api/devices`
- `POST /api/devices` (create an in-memory simulated device)
- `GET /api/telemetry?metric=temperature&range=6H` (`temperature`, `humidity`, or `pressure`; ranges `1H`, `6H`, or `24H`)
- `GET /api/rules`
- `POST /api/rules` (validate and create an in-memory sample rule)
- `PATCH /api/rules/{id}` (set a sample rule to `active` or `paused`)
- `POST /api/rules/validate` (validate a rule JSON body; does not save it)

Successful responses include sample data. Errors use a consistent `{ "error": { "code": "...", "message": "..." }, "sample": true }` shape. The telemetry endpoint defaults to `temperature` and `6H`; it rejects unsupported or repeated query parameters and invalid metric or range values.

## Internship deliverables

The assignment letter lists source code (if applicable), project documentation, a project report, a presentation, model evaluation results (if applicable), and a final demonstration (if applicable). It also expects periodic progress updates and work to be original.

